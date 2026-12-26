"""Where keys are kept: the encrypted local vault, or the system keyring when it is chosen."""
from __future__ import annotations

import base64
import configparser
import json
import os
import shutil
import subprocess
import uuid
from pathlib import Path
from threading import RLock
from typing import Any

if __package__:
    from .common import AppError
else:
    from common import AppError

try:
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    from cryptography.hazmat.primitives.kdf.scrypt import Scrypt
except ImportError:  # Fail closed: never fall back to plaintext storage.
    AESGCM = None
    Scrypt = None

APP_ID = "org.vi.studio"


class EncryptedCredentialVault:
    """Scrypt + AES-GCM vault, unlocked only in process memory by its owner."""

    FORMAT = "vi-studio-encrypted-credentials"
    VERSION = 1
    AAD = b"org.vi.studio:credentials:v1"
    SCRYPT_N = 2 ** 15

    def __init__(self, path: str | Path):
        self.path = Path(path)
        self._key: bytes | None = None
        self._entries: dict[str, str] | None = None
        self._salt: bytes | None = None
        self._lock = RLock()

    @property
    def exists(self) -> bool:
        return self.path.is_file()

    @property
    def unlocked(self) -> bool:
        return self._key is not None and self._entries is not None

    @staticmethod
    def _derive(password: str, salt: bytes) -> bytes:
        if AESGCM is None or Scrypt is None:
            raise AppError(503, "vault_crypto_unavailable", "Secure vault support is unavailable in this Python installation.")
        return Scrypt(salt=salt, length=32, n=EncryptedCredentialVault.SCRYPT_N, r=8, p=1).derive(password.encode("utf-8"))

    @staticmethod
    def _validate_password(password: Any) -> str:
        if not isinstance(password, str) or len(password) < 12 or len(password) > 1024:
            raise AppError(400, "vault_password_policy", "Use a vault master password between 12 and 1,024 characters.")
        return password

    def _encrypt(self, entries: dict[str, str], key: bytes, salt: bytes) -> bytes:
        nonce = os.urandom(12)
        plaintext = json.dumps(entries, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        ciphertext = AESGCM(key).encrypt(nonce, plaintext, self.AAD)
        envelope = {
            "format": self.FORMAT,
            "version": self.VERSION,
            "kdf": "scrypt",
            "scrypt_n": self.SCRYPT_N,
            "salt": base64.b64encode(salt).decode("ascii"),
            "nonce": base64.b64encode(nonce).decode("ascii"),
            "ciphertext": base64.b64encode(ciphertext).decode("ascii"),
        }
        return json.dumps(envelope, separators=(",", ":")).encode("ascii")

    def _write(self, entries: dict[str, str], key: bytes, salt: bytes) -> None:
        raw = self._encrypt(entries, key, salt)
        self.path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        os.chmod(self.path.parent, 0o700)
        temp = self.path.with_name(self.path.name + ".tmp-" + uuid.uuid4().hex)
        fd = os.open(temp, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        try:
            with os.fdopen(fd, "wb") as stream:
                stream.write(raw)
                stream.flush()
                os.fsync(stream.fileno())
            os.replace(temp, self.path)
            os.chmod(self.path, 0o600)
            dir_fd = os.open(self.path.parent, os.O_RDONLY | getattr(os, "O_DIRECTORY", 0))
            try:
                os.fsync(dir_fd)
            finally:
                os.close(dir_fd)
        finally:
            try:
                temp.unlink()
            except FileNotFoundError:
                pass

    def create(self, password: Any) -> None:
        password = self._validate_password(password)
        if AESGCM is None or Scrypt is None:
            raise AppError(503, "vault_crypto_unavailable", "Secure vault support is unavailable in this Python installation.")
        with self._lock:
            if self.exists:
                raise AppError(409, "vault_exists", "An encrypted credential vault already exists. Unlock it to continue.")
            salt = os.urandom(32)
            key = self._derive(password, salt)
            self._write({}, key, salt)
            self._key, self._salt, self._entries = key, salt, {}

    def unlock(self, password: Any) -> None:
        password = self._validate_password(password)
        self.unlock_with_key(lambda salt:self._derive(password,salt))

    def remember_key(self) -> str:
        with self._lock:
            if not self.unlocked:
                raise AppError(428, "vault_locked", "Unlock your Vi Studio vault first.")
            return base64.b64encode(self._key).decode("ascii")

    def unlock_with_key(self, derive_key) -> None:
        with self._lock:
            if not self.exists:
                raise AppError(404, "vault_missing", "No encrypted credential vault exists. Create one first.")
            if self.path.stat().st_mode & 0o077:
                raise AppError(500, "vault_permissions", "The encrypted vault file permissions are too open. Restrict access before unlocking it.")
            try:
                raw = self.path.read_bytes()
                if len(raw) > 256 * 1024:
                    raise ValueError("vault too large")
                envelope = json.loads(raw.decode("ascii"))
                if (envelope.get("format") != self.FORMAT or envelope.get("version") != self.VERSION
                        or envelope.get("kdf") != "scrypt" or envelope.get("scrypt_n") != self.SCRYPT_N):
                    raise ValueError("unsupported vault format")
                salt = base64.b64decode(envelope["salt"], validate=True)
                nonce = base64.b64decode(envelope["nonce"], validate=True)
                ciphertext = base64.b64decode(envelope["ciphertext"], validate=True)
                if len(salt) != 32 or len(nonce) != 12 or len(ciphertext) > 128 * 1024:
                    raise ValueError("invalid vault fields")
                key = derive_key(salt)
                plaintext = AESGCM(key).decrypt(nonce, ciphertext, self.AAD)
                entries = json.loads(plaintext.decode("utf-8"))
                if not isinstance(entries, dict) or any(k not in ("open-webui", "vi-bridge", "serper", "anthropic", "igdb", "omdb", "comicvine") or not isinstance(v, str) for k, v in entries.items()):
                    raise ValueError("invalid credential records")
            except AppError:
                raise
            except Exception:
                raise AppError(403, "vault_unlock_failed", "The vault password is incorrect or the encrypted vault is damaged.")
            self._key, self._salt, self._entries = key, salt, entries

    def lock(self) -> None:
        with self._lock:
            self._entries = None
            self._key = None
            self._salt = None

    def get(self, service: str) -> str | None:
        with self._lock:
            if not self.unlocked:
                return None
            return self._entries.get(service)  # type: ignore[union-attr]

    def put(self, service: str, secret: str) -> None:
        if service not in ("open-webui", "vi-bridge", "serper", "anthropic", "igdb", "omdb", "comicvine"):
            raise AppError(400, "invalid_credential_service", "Unknown credential service.")
        if not self.unlocked:
            raise AppError(423, "vault_locked", "Create or unlock the encrypted local vault in Settings before saving credentials.")
        with self._lock:
            entries = dict(self._entries or {})
            entries[service] = secret
            self._write(entries, self._key, self._salt)  # type: ignore[arg-type]
            self._entries = entries

    def clear(self, service: str) -> None:
        if not self.unlocked:
            raise AppError(423, "vault_locked", "Unlock the encrypted local vault in Settings before removing credentials.")
        with self._lock:
            entries = dict(self._entries or {})
            entries.pop(service, None)
            self._write(entries, self._key, self._salt)  # type: ignore[arg-type]
            self._entries = entries

    def status(self) -> dict[str, Any]:
        return {
            "exists": self.exists,
            "unlocked": self.unlocked,
            "credentials_saved": bool(self._entries) if self.unlocked else None,
            "algorithm": "AES-256-GCM with scrypt",
        }


class CredentialStore:
    """Keep credentials in Secret Service or KDE Wallet, never in the app database."""

    def __init__(self, executable: str | None = None, kwallet_executable: str | None = None,
                 wallet_name: str | None = None, wallet_config: str | Path | None = None,
                 vault_path: str | Path | None = None, mode: str = "encrypted_vault"):
        self.executable = executable if executable is not None else shutil.which("secret-tool")
        self.kwallet_executable = kwallet_executable if kwallet_executable is not None else shutil.which("kwallet-query")
        self.wallet_config = Path(wallet_config).expanduser() if wallet_config else Path.home() / ".config" / "kwalletrc"
        self.wallet_name = wallet_name or os.environ.get("KDE_WALLET_NAME") or self._configured_wallet_name(self.wallet_config)
        self.kwallet_enabled = self._configured_wallet_enabled(self.wallet_config)
        self.secret_service_configured = self._configured_secret_service(self.wallet_config)
        self.vault = EncryptedCredentialVault(vault_path) if vault_path else None
        self.mode = mode if mode in ("encrypted_vault", "system_keyring") else "encrypted_vault"
        self.last_error_code = "credential_store_unavailable"
        # KWallet creates the standard Passwords folder with a new wallet. The
        # CLI cannot create an arbitrary folder, so target this standard folder.
        self.wallet_folder = "Passwords"

    @staticmethod
    def _configured_wallet_name(config_path: str | Path | None = None) -> str:
        config = configparser.ConfigParser()
        config.optionxform = str
        path = Path(config_path).expanduser() if config_path else Path.home() / ".config" / "kwalletrc"
        try:
            config.read(path)
            wallet = config["Wallet"]
            if wallet.getboolean("Use One Wallet", fallback=True):
                return wallet.get("Default Wallet", "kdewallet").strip() or "kdewallet"
            return wallet.get("Local Wallet", "localwallet").strip() or "localwallet"
        except (KeyError, ValueError, OSError):
            return "kdewallet"

    @staticmethod
    def _configured_wallet_enabled(config_path: str | Path | None = None) -> bool:
        config = configparser.ConfigParser()
        config.optionxform = str
        path = Path(config_path).expanduser() if config_path else Path.home() / ".config" / "kwalletrc"
        try:
            config.read(path)
            return config["Wallet"].getboolean("Enabled", fallback=True)
        except (KeyError, ValueError, OSError):
            return True

    @staticmethod
    def _configured_secret_service(config_path: str | Path | None = None) -> bool | None:
        config = configparser.ConfigParser()
        config.optionxform = str
        path = Path(config_path).expanduser() if config_path else Path.home() / ".config" / "kwalletrc"
        try:
            config.read(path)
            section = config["org.freedesktop.secrets"]
            return section.getboolean("apiEnabled", fallback=False)
        except (KeyError, ValueError, OSError):
            return None

    def failure_message(self) -> str:
        messages = {
            "wallet_not_found": f"KDE Wallet '{self.wallet_name}' is not visible to Vi Studio. Start the server inside your logged-in KDE session; if it already is, verify this wallet name in KWallet Manager.",
            "wallet_disabled": "KDE Wallet is disabled in this session. Vi Studio will not change that system setting; create or unlock the encrypted local vault in Settings instead.",
            "wallet_locked": "KDE Wallet could not be opened. Unlock it in KWallet Manager and retry.",
            "wallet_folder_missing": "The Passwords folder is missing from KDE Wallet. Restore it in KWallet Manager and retry.",
            "wallet_operation_failed": "KDE Wallet rejected the write. Check its access settings in KWallet Manager.",
            "wallet_timeout": "KDE Wallet did not answer. Unlock it in KWallet Manager and retry.",
            "wallet_command_unavailable": "The KDE Wallet command could not run. Start Vi Studio from your KDE desktop session.",
            "vault_setup_required": "KDE Wallet is unavailable. Create an encrypted local vault in Settings before saving credentials.",
            "vault_locked": "Unlock the encrypted local vault in Settings before saving or removing credentials.",
            "vault_crypto_unavailable": "Secure vault support is unavailable in this Python installation.",
            "credential_store_unavailable": "Could not save the credential. Unlock KDE Wallet and try again, or start Vi Studio from your KDE desktop session.",
        }
        return messages.get(self.last_error_code, messages["credential_store_unavailable"])

    def available(self) -> bool:
        if self.mode == "encrypted_vault":
            return bool(self.vault and self.vault.exists and self.vault.unlocked)
        return bool(self.executable or (self.kwallet_executable and self.kwallet_enabled))

    def _wallet(self, service: str, action: str, secret: str | None = None) -> str | None | bool:
        if not self.kwallet_enabled:
            self.last_error_code = "wallet_disabled"
            return None if action == "get" else False
        if not self.kwallet_executable:
            return None if action == "get" else False
        args = [self.kwallet_executable]
        entry = f"{APP_ID}:{service}"
        if action == "get":
            args += ["--read-password", entry]
        else:
            args += ["--write-password", entry]
        args += ["--folder", self.wallet_folder, self.wallet_name]
        try:
            result = subprocess.run(args, input=(secret or "") + "\n" if action == "put" else None,
                                    check=False, capture_output=True, text=True, timeout=20)
        except subprocess.TimeoutExpired:
            self.last_error_code = "wallet_timeout"
            return None if action == "get" else False
        except OSError:
            self.last_error_code = "wallet_command_unavailable"
            return None if action == "get" else False
        if result.returncode != 0:
            self.last_error_code = {
                1: "wallet_not_found",
                2: "wallet_locked",
                3: "wallet_folder_missing",
                4: "wallet_operation_failed",
            }.get(result.returncode, "wallet_operation_failed")
            return None if action == "get" else False
        self.last_error_code = ""
        if action == "get":
            value = result.stdout.rstrip("\r\n")
            return value or None
        return True

    def get(self, service: str) -> str | None:
        if self.mode == "encrypted_vault":
            return self.vault.get(service) if self.vault and self.vault.unlocked else None
        if self.executable:
            try:
                result = subprocess.run(
                    [self.executable, "lookup", "application", APP_ID, "service", service],
                    check=False, capture_output=True, text=True, timeout=5,
                )
                value = result.stdout.rstrip("\r\n")
                if result.returncode == 0 and value:
                    return value
            except (OSError, subprocess.TimeoutExpired):
                pass
        wallet_value = self._wallet(service, "get")
        if isinstance(wallet_value, str):
            return wallet_value
        return None

    def put(self, service: str, secret: str) -> bool:
        self.last_error_code = "credential_store_unavailable"
        if not secret or "\n" in secret or "\r" in secret:
            return False
        if self.mode == "encrypted_vault":
            if not self.vault or not self.vault.exists:
                self.last_error_code = "vault_setup_required"
                return False
            if not self.vault.unlocked:
                self.last_error_code = "vault_locked"
                return False
            try:
                self.vault.put(service, secret)
                return True
            except AppError as exc:
                self.last_error_code = exc.code
                return False
        if self.executable:
            try:
                result = subprocess.run(
                    [self.executable, "store", "--label=Vi Studio credential",
                     "application", APP_ID, "service", service],
                    input=secret + "\n", check=False, capture_output=True,
                    text=True, timeout=20,
                )
                if result.returncode == 0:
                    return True
            except (OSError, subprocess.TimeoutExpired):
                pass
        if self._wallet(service, "put", secret) is True:
            return True
        return False

    def clear(self, service: str) -> bool:
        if self.mode == "encrypted_vault":
            if not self.vault or not self.vault.exists:
                self.last_error_code = "vault_setup_required"
                return False
            if not self.vault.unlocked:
                self.last_error_code = "vault_locked"
                return False
            try:
                self.vault.clear(service)
                return True
            except AppError as exc:
                self.last_error_code = exc.code
                return False
        cleared = False
        if self.executable:
            try:
                result = subprocess.run(
                    [self.executable, "clear", "application", APP_ID, "service", service],
                    check=False, capture_output=True, text=True, timeout=10,
                )
                cleared = result.returncode == 0
            except (OSError, subprocess.TimeoutExpired):
                pass
        if self.kwallet_executable and self.kwallet_enabled:
            # kwallet-query has no delete operation; overwrite the entry with an
            # empty value so the credential is no longer retrievable by this app.
            wallet_cleared = self._wallet(service, "put", "") is True
            cleared = cleared or wallet_cleared
        return cleared

    def create_vault(self, password: Any) -> None:
        if not self.vault:
            raise AppError(503, "vault_unavailable", "Encrypted local vault storage is not configured.")
        self.vault.create(password)

    def unlock_vault(self, password: Any) -> None:
        if not self.vault:
            raise AppError(503, "vault_unavailable", "Encrypted local vault storage is not configured.")
        self.vault.unlock(password)

    def lock_vault(self) -> None:
        if self.vault:
            self.vault.lock()
