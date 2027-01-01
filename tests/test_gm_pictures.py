"""Game Master pictures: made-up bytes in temporary folders only."""
import base64
import json
import os
import tempfile
import unittest
from datetime import date
from pathlib import Path
from unittest import mock
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from backend import backup, gm_pictures
from backend.app import StudioState
from tests.test_routes20 import RouteCase

JPEG = b"\xff\xd8\xff\xe0 made-up jpeg"
PNG = b"\x89PNG\r\n\x1a\n made-up png"
WEBP = b"RIFF\x00\x00\x00\x00WEBP made-up webp"
NAMES = """starwars starwars-old-republic starwars-mandalorian-wars starwars-revans-empire
starwars-galactic-cold-war starwars-galactic-republic starwars-high-republic starwars-galactic-crisis
starwars-clone-wars starwars-galactic-empire starwars-imperial-consolidation starwars-age-of-rebellion
starwars-galactic-civil-war starwars-new-republic starwars-imperial-remnant starwars-outer-rim-frontier
starwars-first-order dnd dnd-adnd-2e dnd-3-5 dnd-5e middle-earth middle-earth-fall-of-arthedain
middle-earth-long-twilight middle-earth-war-of-the-ring cyberpunk cyberpunk-blade-runner
cyberpunk-night-city""".split()


def b64(data):
    return base64.b64encode(data).decode()


def put(state, slot="dnd", data=PNG, thumb=JPEG):
    return gm_pictures.change(state, {"op": "set", "slot": slot, "data": b64(data), "thumb": b64(thumb)})


class Pictures(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.state = StudioState(temp.name)
        self.folder = Path(temp.name) / "gm-pictures"

    def files(self):
        return sorted(p.name for p in self.folder.iterdir())

    def refused(self, message, **kw):
        with self.assertRaises(gm_pictures.PictureError) as caught:
            put(self.state, **kw)
        self.assertEqual(str(caught.exception), message)

    def test_the_28_places(self):
        self.assertEqual(list(gm_pictures.SLOTS), NAMES)
        self.assertEqual(len(set(NAMES)), 28)

    def test_set_then_read(self):
        self.assertEqual(gm_pictures.read(self.state), {"pictures": {}})
        for slot, data, ext, kind in (("starwars", JPEG, "jpg", "image/jpeg"), ("dnd", PNG, "png", "image/png"),
                                      ("cyberpunk", WEBP, "webp", "image/webp")):
            rev = put(self.state, slot, data)["pictures"][slot]
            self.assertRegex(rev, r"^[0-9a-f]{12}$")
            self.assertEqual(gm_pictures.image(self.state, slot, False), (data, kind))
            self.assertEqual(gm_pictures.image(self.state, slot, True), (JPEG, "image/jpeg"))
            self.assertIn(f"{slot}.{ext}", self.files())
        self.assertEqual(self.folder.stat().st_mode & 0o777, 0o700)
        self.assertEqual((self.folder / "dnd.png").stat().st_mode & 0o777, 0o600)

    def test_a_new_picture_replaces_the_old_one(self):
        first = put(self.state, data=PNG)["pictures"]["dnd"]
        second = put(self.state, data=JPEG)["pictures"]["dnd"]
        self.assertNotEqual(first, second)
        self.assertEqual(self.files(), ["dnd.jpg", "dnd.thumb.jpg"])

    def test_size(self):
        put(self.state, data=PNG + b"x" * (8_000_000 - len(PNG)))
        self.refused("The picture is larger than 8 MB.", data=PNG + b"x" * (8_000_001 - len(PNG)))

    def test_refusals(self):
        self.refused("This file is not a JPEG, PNG or WebP image.", data=b"just some text")
        for slot in ("../x", "starwars/", "STARWARS", "unknown", "", None, ["dnd"]):
            self.refused("Unknown picture place.", slot=slot)
        self.refused("The small copy of the picture is not valid.", thumb=PNG)
        self.refused("The small copy of the picture is not valid.", thumb=JPEG + b"x" * 307_200)
        for data in ({"op": "other", "slot": "dnd"}, {"op": "set", "slot": "dnd", "data": 4}, None):
            with self.assertRaises(gm_pictures.PictureError):
                gm_pictures.change(self.state, data)
        self.assertIsNone(gm_pictures.image(self.state, "../x", False))

    def test_remove(self):
        put(self.state)
        for _ in range(2):
            self.assertEqual(gm_pictures.change(self.state, {"op": "remove", "slot": "dnd"}), {"pictures": {}})
        self.assertEqual(self.files(), [])
        self.assertIsNone(gm_pictures.image(self.state, "dnd", True))

    def test_a_failed_write_leaves_the_old_picture(self):
        put(self.state)
        with mock.patch("backend.gm_pictures.os.replace", side_effect=OSError):
            self.refused("The picture could not be saved.", data=JPEG)
        self.assertEqual(self.files(), ["dnd.png", "dnd.thumb.jpg"])
        self.assertEqual(gm_pictures.image(self.state, "dnd", False)[0], PNG)

    def test_a_failed_small_copy_brings_the_old_picture_back(self):
        real = os.replace

        def refuse_the_new_small_copy(source, target):
            if str(target).endswith(".thumb.jpg"):
                raise OSError
            real(source, target)
        # The same kind of file, another kind, then a place that was empty.
        for old, new in ((PNG, PNG + b"new"), (PNG, JPEG), (None, JPEG)):
            with self.subTest(old=old, new=new[:4]):
                gm_pictures.change(self.state, {"op": "remove", "slot": "dnd"})
                if old:
                    put(self.state)
                before = {name: (gm_pictures._folder(self.state) / name).read_bytes() for name in self.files()}
                with mock.patch("backend.gm_pictures.os.replace", side_effect=refuse_the_new_small_copy):
                    self.refused("The picture could not be saved.", data=new)
                after = {name: (gm_pictures._folder(self.state) / name).read_bytes() for name in self.files()}
                self.assertEqual(after, before)

    def test_the_daily_backup_does_not_hold_the_folder(self):
        put(self.state)
        backup.run(self.state, date(2026, 12, 31))
        self.assertEqual([p for p in backup.folder(self.state).rglob("*") if "dnd" in p.name or "gm-" in p.name], [])
        self.assertTrue(backup.latest(self.state))


class Routes(RouteCase):
    def call(self, path, body=None):
        request = Request(self.url + path, data=None if body is None else json.dumps(body).encode(),
                          headers={"Cookie": self.cookie, "Origin": self.url, "Content-Type": "application/json"})
        try:
            with urlopen(request) as response:
                return response.status, response.headers["Content-Type"], response.read()
        except HTTPError as error:
            return error.code, error.headers["Content-Type"], error.read()

    def test_over_http(self):
        self.serve()
        self.assertEqual(json.loads(self.call("/api/gm-pictures")[2]), {"pictures": {}})
        status, _, raw = self.call("/api/gm-pictures", {"op": "set", "slot": "dnd", "data": b64(PNG), "thumb": b64(JPEG)})
        self.assertEqual(status, 200)
        rev = json.loads(raw)["pictures"]["dnd"]
        self.assertEqual(self.call(f"/api/gm-pictures/dnd?rev={rev}"), (200, "image/png", PNG))
        self.assertEqual(self.call(f"/api/gm-pictures/dnd?rev={rev}&thumb=1"), (200, "image/jpeg", JPEG))
        for path in ("/api/gm-pictures/dnd?rev=000000000000", "/api/gm-pictures/starwars?rev=" + rev,
                     "/api/gm-pictures/..%2Fx?rev=" + rev):
            self.assertEqual(self.call(path)[0], 404, path)
        status, _, raw = self.call("/api/gm-pictures", {"op": "set", "slot": "../x", "data": "", "thumb": ""})
        self.assertEqual((status, json.loads(raw)["error"]["message"]), (400, "Unknown picture place."))
        self.assertEqual(self.call("/gm-pictures.js")[0], 200)


if __name__ == "__main__":
    unittest.main()
