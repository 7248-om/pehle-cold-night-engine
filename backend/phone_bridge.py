"""Send a hosted farmer's frost alerts to the one phone in .env, from this Mac's Messages app.

The hosted site runs on AWS and cannot use Messages. This signs in to it as one farmer, asks for
tonight's alert every few seconds, and sends each new one to WHATSAPP_TO. It works only while it is
running here, changes nothing on AWS, and keeps the sign-in in memory until it stops.

    backend/.venv/bin/python backend/phone_bridge.py https://YOUR-SITE
"""
import json
import os
import sys
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

from live import notify
from whatsapp import from_settings, load_settings

EVERY = 5  # seconds


class Refused(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


class Site:
    def __init__(self, url):
        self.url, self.token = url.rstrip("/"), None

    def call(self, method, path, body=None):
        headers = {"Accept": "application/json", "Content-Type": "application/json"}
        if self.token:
            headers["Authorization"] = "Bearer " + self.token
        request = Request(self.url + "/v2" + path, json.dumps(body).encode() if body is not None else None,
                          headers, method=method)
        try:
            with urlopen(request, timeout=20) as response:
                return json.load(response)
        except HTTPError as error:
            try:
                message = json.load(error)["error"]["message"]
            except (ValueError, KeyError, TypeError):
                message = f"The site answered {error.code}."
            raise Refused(error.code, message) from None


class Bridge:
    """Remembers which farms have an active alert, so each alert is sent once, and again if it comes back."""

    def __init__(self, call, send):
        self.call, self.send, self.active = call, send, {}
        me = call("GET", "/me")["user"]
        self.user_id, self.language = me["user_id"], me.get("language", "hi")

    def check(self, send=True):
        """Look once. Returns the names of farms whose alert is new since the last look."""
        new = []
        for farm in self.call("GET", "/farms")["farms"]:
            if farm["owner_id"] != self.user_id:  # an admin can see everyone's farms
                continue
            result = self.call("GET", f"/farms/{farm['farm_id']}/tonight")
            alert = result.get("alert") or {}
            now = alert.get("created_at") if alert.get("status") == "active" else None
            if now and self.active.get(farm["farm_id"]) != now:
                new.append(farm["name"])
                if send:
                    subject, body = notify.alert_message("alert", self.language, farm, alert, tasks=result.get("tasks"))
                    self.send(f"bridge/{farm['farm_id']}/{alert['updated_at']}", f"*{subject}*\n\n{body}")
            self.active[farm["farm_id"]] = now
        return new


def main(url):
    parts = urlsplit(url)
    if parts.scheme != "https" and parts.hostname not in ("localhost", "127.0.0.1"):
        sys.exit("Use the site's full https:// address.")
    url = f"{parts.scheme}://{parts.netloc}"
    messenger, note = from_settings(load_settings())
    print(note)
    if not messenger:
        sys.exit(1)
    messenger.start = lambda work: work()
    os.environ["PEHLE_SITE_URL"] = url  # the link inside the message
    site = Site(url)
    try:
        email = input("Farmer's email on the hosted site: ").strip()
        site.call("POST", "/auth/code", {"email": email})
        code = input("6-digit code from that inbox: ").strip()
        site.token = site.call("POST", "/auth/verify", {"email": email, "code": code})["token"]
        bridge = Bridge(site.call, messenger.send)
        waiting = bridge.check(send=False)
        if waiting:
            print("There is already an alert tonight for:", ", ".join(waiting))
            if input("Send it to the phone now? (y/n): ").strip().lower() == "y":
                bridge.active = {}
                bridge.check()
        print(f"Watching every {EVERY} seconds. Keep this window open. Ctrl+C to stop.", flush=True)
        while True:
            time.sleep(EVERY)
            try:
                for name in bridge.check():
                    print(time.strftime("%H:%M:%S"), "New frost alert:", name, flush=True)
            except Refused as problem:
                if problem.status in (401, 403):
                    raise
                print("The site refused one check:", problem, flush=True)
            except (URLError, OSError, ValueError):
                print("Could not reach the site. Trying again.", flush=True)
    except Refused as problem:
        sys.exit(f"Stopped: {problem}")
    except (URLError, OSError) as problem:
        sys.exit(f"Could not reach the site ({type(problem).__name__}).")
    except (KeyboardInterrupt, EOFError):
        print("\nStopped.")
    finally:
        if site.token:
            try:
                site.call("POST", "/auth/sign-out")
            except (Refused, OSError, ValueError):
                pass


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("Usage: python backend/phone_bridge.py https://YOUR-SITE")
    main(sys.argv[1])
