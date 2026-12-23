# Vi Ear: app commands, custom phrases, spoken conversation

## Intent
Drive Vi Studio by voice in English and French, then keep talking naturally.

## Approaches
- Parse commands in the page: needs a second copy of the grammar for Vi Ear.
- **Chosen:** one catalog in `backend/voice_commands.py`. The backend matches speech; the page only performs the named UI action it receives.

## Design
- Every built-in command has an English and a French phrase, listed in Settings → Vi Core → Commands together with the slash shortcuts.
- Writer folders, projects and documents, Assistant projects, Game Master campaigns and Bridge applications are reachable by name.
- Custom commands: "When I say" + an action picked from a list. They apply to voice and typed text. "Try a phrase" shows what Vi would do.
- After a command Vi asks "Anything else?" ("Wanna discuss?" after opening a project or folder) and waits the follow-up delay.
- Speech that is not a command starts a voice chat (Assistant page, otherwise the Vi widget). Vi Ear pauses meanwhile. "stop" / "arrête" ends it.
- Not offered by voice: Quit, Restart, the terminal, deleting anything.
