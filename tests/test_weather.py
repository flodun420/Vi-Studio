"""The forecast route: a short memory on the server, and Open-Meteo's refusals said in words."""
import io
import json
from pathlib import Path
import unittest
from unittest.mock import patch
from urllib.error import HTTPError

from backend import vi_context
from test_routes20 import Keys, RouteCase

PLACE = "/api/weather?lat=1&lon=2"


class Forecast(RouteCase):
    def setUp(self):
        self.serve(Keys())
        self.sent, self.refusal, self.now = [], None, 1000.0
        case = self

        class Opener:
            def open(self, request, timeout):
                case.sent.append(request.full_url)
                if case.refusal:
                    status, reason = case.refusal
                    raise HTTPError(request.full_url, status, "Refused", {},
                                    io.BytesIO(json.dumps({"error": True, "reason": reason}).encode()))
                return io.BytesIO(json.dumps({"current": {"temperature_2m": len(case.sent)}, "daily": {}}).encode())

        for patcher in (patch.object(vi_context, "build_opener", return_value=Opener()),
                        patch.object(vi_context, "last_forecast", None),
                        patch.object(vi_context, "monotonic", lambda: self.now)):
            patcher.start()
            self.addCleanup(patcher.stop)

    def test_a_recent_forecast_is_not_asked_for_again(self):
        first = self.call(PLACE)
        self.now += 599
        self.assertEqual(self.call(PLACE), first)
        self.assertEqual(len(self.sent), 1)

    def test_an_old_forecast_is_asked_for_again(self):
        self.call(PLACE)
        self.now += 600
        self.assertEqual(self.call(PLACE)[1]["current"]["temperature_2m"], 2)

    def test_another_place_is_asked_for(self):
        self.call(PLACE)
        self.call("/api/weather?lat=3&lon=4")
        self.assertEqual(len(self.sent), 2)

    def test_the_daily_limit_is_said(self):
        self.refusal = (429, "Daily API request limit exceeded. Please try again tomorrow.")
        status, body = self.call(PLACE)
        self.assertEqual(status, 429)
        self.assertEqual(body["error"]["code"], "weather_limit")
        self.assertEqual(body["error"]["message"], "The weather service's daily limit is reached. Try again tomorrow.")

    def test_a_shorter_limit_is_not_called_daily(self):
        self.refusal = (429, "Minutely API request limit exceeded. Please try again in one minute.")
        status, body = self.call(PLACE)
        self.assertEqual(status, 429)
        self.assertEqual(body["error"]["message"], "The weather service's request limit is reached. Try again later.")

    def test_a_refusal_is_not_remembered(self):
        self.refusal = (429, "Daily API request limit exceeded.")
        self.call(PLACE)
        self.refusal = None
        self.assertEqual(self.call(PLACE)[0], 200)

    def test_a_server_told_to_stay_offline_asks_nothing(self):
        with patch.dict("os.environ", {"VI_STUDIO_WEATHER": "off"}):
            status, body = self.call(PLACE)
        self.assertEqual((status, body["error"]["code"], self.sent), (400, "weather", []))

    def test_the_interface_tests_keep_their_server_offline(self):
        script = (Path(__file__).parent.parent / "scripts" / "dev-test-server.sh").read_text()
        self.assertIn("export VI_STUDIO_WEATHER=off", script)

    def test_another_failure_stays_as_before(self):
        self.refusal = (500, "Broken")
        status, body = self.call(PLACE)
        self.assertEqual((status, body["error"]["code"]), (400, "weather"))


if __name__ == "__main__":
    unittest.main()
