"""Send the farm's frost alert to one real phone through Meta's WhatsApp Cloud API.

Off unless the local .env file switches it on. The only recipient is WHATSAPP_TO, a phone you own.
The fictional farmers have no numbers. Tests and the hosted website never create a WhatsApp object.

WhatsApp only lets a business start a conversation with a template that Meta has approved. Ours is
TEMPLATE below; each alert fills in its crops and deadline. Until it is approved, the same words go
as plain text, which reaches the phone only within 24 hours of its last message to the test number.

    backend/.venv/bin/python backend/whatsapp.py template   create the template, or show its status
    backend/.venv/bin/python backend/whatsapp.py            send one test alert
"""
import json
import os
import re
import sys
import threading
from datetime import datetime
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

sys.path.insert(0, str(Path(__file__).resolve().parent / "src"))
from pehle_engine.hindi import farm_alert_parts

API = "https://graph.facebook.com/v23.0/"
ENV_FILE = Path(__file__).resolve().parents[1] / ".env"
NAMES = ("WHATSAPP_TOKEN", "WHATSAPP_PHONE_ID", "WHATSAPP_ACCOUNT_ID", "WHATSAPP_TO")
MAX_MESSAGES = 20  # Per server start, so a loop can never flood the phone.
TEMPLATE, LANGUAGE = "pehle_frost_alert", "hi"
# Draft Hindi, not yet checked by a fluent speaker. Meta does not allow a value first or last.
BODY = ("*पहले · पाले की चेतावनी*\n\nयह एक अभ्यास है। आज रात आपके {{crops}} के खेत में पाला लग सकता है। "
        "{{when}} देखें कि क्या करना है।\n\n_नकली डेटा · डेमो_")
NO_TEMPLATE = {132001, 132015, 132016}  # Not approved yet, paused or disabled.
REASONS = {0: "keys", 10: "keys", 190: "keys", 200: "keys", 100: "setup", 133010: "setup",
           131030: "not_allowed", 131047: "window"}


def load_settings(path=ENV_FILE, environ=os.environ, names=("PEHLE_WHATSAPP", *NAMES)):
    """Read .env, with real environment variables winning. Values are never printed."""
    found = {}
    if path.exists():
        for line in path.read_text(encoding="utf-8").splitlines():
            name, equals, value = line.strip().partition("=")
            if equals and not name.startswith("#"):
                found[name.strip()] = value.strip().strip("\"'")
    return {name: environ.get(name, found.get(name, "")) for name in names}


def from_settings(settings):
    """Return (sender or None, one line for the terminal)."""
    if settings["PEHLE_WHATSAPP"].lower() != "on":
        return None, "WhatsApp: off. Nothing is sent to a real phone."
    missing = [name for name in NAMES if not settings[name]]
    if missing:
        return None, "WhatsApp: off. Missing in .env: " + ", ".join(missing)
    for name in ("WHATSAPP_PHONE_ID", "WHATSAPP_ACCOUNT_ID"):
        if not settings[name].isdigit():
            return None, f"WhatsApp: off. {name} is the long ID number from Meta's API Setup page."
    phone = re.sub(r"[\s()-]", "", settings["WHATSAPP_TO"])
    if not re.fullmatch(r"\+[1-9]\d{7,14}", phone):
        return None, "WhatsApp: off. WHATSAPP_TO needs a country code, like +91 and then the number."
    return (WhatsApp(settings["WHATSAPP_TOKEN"], settings["WHATSAPP_PHONE_ID"],
                     settings["WHATSAPP_ACCOUNT_ID"], phone.lstrip("+")),
            "WhatsApp: ON. Each new night sends one real message to the phone in .env.")


def alert_values(alert):
    """The two things that change from alert to alert, in the same words the app shows."""
    deadline = alert["action_by"] and datetime.fromisoformat(alert["action_by"])
    crops, when = farm_alert_parts(list(dict.fromkeys(f["crop"] for f in alert["fields_at_risk"])), deadline)
    return {"crops": crops, "when": when}


def in_background(work):
    threading.Thread(target=work, daemon=True).start()


class WhatsApp:
    def __init__(self, token, phone_id, account_id, recipient, call=None, start=in_background):
        self.auth = "Bearer " + token
        self.phone_id, self.account_id, self.recipient = phone_id, account_id, recipient
        self.call, self.start = call or self.meta, start
        self.messages = {}  # Kept in memory, like the rest of the local demo.

    def meta(self, path, body=None):
        """One request to Meta. Errors become a code, so no token or phone number reaches the log."""
        request = Request(API + path, json.dumps(body).encode() if body else None,
                          {"Authorization": self.auth, "Content-Type": "application/json"})
        try:
            with urlopen(request, timeout=10) as response:
                return json.load(response)
        except HTTPError as error:
            try:
                code = json.load(error)["error"]["code"]
            except (ValueError, KeyError, TypeError):
                code = error.code
            return {"error": code}

    def send(self, key, values):
        """Send once per key, in the background. Never raises into the replay."""
        if key in self.messages:
            return
        if len(self.messages) >= MAX_MESSAGES:
            self.messages[key] = {"status": "failed", "reason": "limit", "pending": False}
            return
        self.messages[key] = {"status": "sending", "reason": None, "pending": True}
        self.start(lambda: self.deliver(key, values))

    def post(self, kind, content):
        return self.call(self.phone_id + "/messages", {
            "messaging_product": "whatsapp", "recipient_type": "individual", "to": self.recipient,
            "type": kind, kind: content})

    def deliver(self, key, values):
        route, code = "template", None
        try:
            reply = self.post("template", {
                "name": TEMPLATE, "language": {"code": LANGUAGE},
                "components": [{"type": "body", "parameters": [
                    {"type": "text", "parameter_name": name, "text": text} for name, text in values.items()]}]})
            if reply.get("error") in NO_TEMPLATE:
                route, text = "plain text", BODY
                for name, value in values.items():
                    text = text.replace("{{" + name + "}}", value)
                reply = self.post("text", {"body": text})
            code = reply.get("error")
            accepted = code is None and bool(reply["messages"][0]["id"])
        except (OSError, ValueError, KeyError, IndexError):
            accepted = False
        # Meta reports delivery only to a public web address, so accepted is all this demo can know.
        self.messages[key] = ({"status": "accepted", "reason": None, "pending": False} if accepted else
                              {"status": "failed", "reason": REASONS.get(code, "other"), "pending": False})
        print(f"WhatsApp: accepted as {route}. Check the phone." if accepted else
              f"WhatsApp: failed ({self.messages[key]['reason']}, code {code})", flush=True)

    def status(self, key):
        return {"channel": "whatsapp", **self.messages[key]} if key in self.messages else None

    def template(self):
        """Show the template's review status, creating it the first time."""
        path = self.account_id + "/message_templates"
        found = self.call(path + "?" + urlencode({"name": TEMPLATE, "fields": "name,language,status"}))
        if "error" in found:
            return f"Template: could not check (code {found['error']})"
        for row in found.get("data", []):
            if (row["name"], row["language"]) == (TEMPLATE, LANGUAGE):
                return f"Template: {row['status']}"
        made = self.call(path, {
            "name": TEMPLATE, "language": LANGUAGE, "category": "UTILITY", "parameter_format": "NAMED",
            "components": [{"type": "BODY", "text": BODY, "example": {"body_text_named_params": [
                {"param_name": name, "example": text} for name, text in SAMPLE.items()]}}]})
        return (f"Template: could not create (code {made['error']})" if "error" in made
                else f"Template: created, {made['status']}")


SAMPLE = {"crops": "आलू और सरसों", "when": "रात ग्यारह बजे से पहले"}

if __name__ == "__main__":
    messenger, note = from_settings(load_settings())
    if not messenger:
        print(note)
    elif sys.argv[1:] == ["template"]:
        print(messenger.template())
    else:
        messenger.start = lambda work: work()
        messenger.send("setup-check", SAMPLE)
