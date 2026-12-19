"""WhatsApp sender. Every test uses a fake Meta; nothing leaves this machine."""
import io
import json
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from datetime import datetime
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import whatsapp
from pehle_engine.hindi import farm_alert_hi
from whatsapp import BODY, MAX_MESSAGES, SAMPLE, MacMessages, TwilioWhatsApp, WhatsApp, alert_values, from_settings, load_settings

GOOD = {"PEHLE_WHATSAPP": "on", "WHATSAPP_TOKEN": "secret-token", "WHATSAPP_PHONE_ID": "111222333",
        "WHATSAPP_ACCOUNT_ID": "444555666", "WHATSAPP_TO": "+91 00000 12345"}
SENT = {"messages": [{"id": "wamid.1"}]}


class WhatsAppTests(unittest.TestCase):
    def setUp(self):
        self.out = io.StringIO()
        self.enterContext(redirect_stdout(self.out))

    def sender(self, *replies):
        self.calls = []
        queue = list(replies)

        def call(path, body=None):
            self.calls.append((path, body))
            reply = queue.pop(0) if len(queue) > 1 else queue[0]
            if isinstance(reply, Exception):
                raise reply
            return reply
        return WhatsApp("secret-token", "111222333", "444555666", "910000012345",
                        call=call, start=lambda work: work())

    def test_off_unless_switched_on_and_complete(self):
        self.assertIsNone(from_settings({**GOOD, "PEHLE_WHATSAPP": "off"})[0])
        for name in whatsapp.NAMES:
            sender, note = from_settings({**GOOD, name: ""})
            self.assertIsNone(sender)
            self.assertIn(name, note)
        self.assertIsNone(from_settings({**GOOD, "WHATSAPP_TO": "12345"})[0])
        self.assertIsNone(from_settings({**GOOD, "WHATSAPP_PHONE_ID": "+1 555"})[0])
        sender, note = from_settings(GOOD)
        self.assertEqual(sender.recipient, "910000012345")
        for private in ("secret-token", "12345"):
            self.assertNotIn(private, note)

    def test_environment_wins_over_the_file(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / ".env"
            path.write_text('# note\nPEHLE_WHATSAPP=on\nWHATSAPP_TO="+910000012345"\n')
            settings = load_settings(path, {"PEHLE_WHATSAPP": "off"})
        self.assertEqual((settings["PEHLE_WHATSAPP"], settings["WHATSAPP_TO"]), ("off", "+910000012345"))

    def test_sends_the_approved_template_once_per_key(self):
        sender = self.sender(SENT)
        sender.send("run", SAMPLE)
        sender.send("run", SAMPLE)
        self.assertEqual(len(self.calls), 1)
        path, body = self.calls[0]
        self.assertEqual((path, body["to"], body["type"]), ("111222333/messages", "910000012345", "template"))
        self.assertEqual([(p["parameter_name"], p["text"]) for p in body["template"]["components"][0]["parameters"]],
                         list(SAMPLE.items()))
        # Accepted is the most this demo can know. It must never say delivered.
        self.assertEqual(sender.status("run"),
                         {"channel": "whatsapp", "status": "accepted", "reason": None, "pending": False})
        self.assertIsNone(sender.status("other"))

    def test_plain_text_until_the_template_is_approved(self):
        sender = self.sender({"error": 132001}, SENT)
        sender.send("run", SAMPLE)
        text = self.calls[1][1]["text"]["body"]
        self.assertIn(SAMPLE["crops"], text)
        self.assertNotIn("{{", text)
        self.assertEqual(sender.status("run")["status"], "accepted")
        self.assertIn("plain text", self.out.getvalue())

    def test_failures_give_a_plain_reason_and_are_not_resent(self):
        for code, reason in ((190, "keys"), (131030, "not_allowed"), (100, "setup"), (12345, "other")):
            sender = self.sender({"error": code})
            sender.send("run", SAMPLE)
            self.assertEqual((sender.status("run")["status"], sender.status("run")["reason"]), ("failed", reason))
            self.assertEqual(len(self.calls), 1)

    def test_no_network_or_an_odd_reply_does_not_stop_the_replay(self):
        for reply in (OSError("offline"), {}, {"messages": []}):
            sender = self.sender(reply)
            sender.send("run", SAMPLE)
            self.assertEqual(sender.status("run")["reason"], "other")

    def test_stops_at_the_limit(self):
        sender = self.sender(SENT)
        for n in range(MAX_MESSAGES + 5):
            sender.send(n, SAMPLE)
        self.assertEqual(len(self.calls), MAX_MESSAGES)
        self.assertEqual(sender.status(MAX_MESSAGES)["reason"], "limit")

    def test_meta_errors_become_codes_and_secrets_stay_out_of_the_log(self):
        sender = WhatsApp("secret-token", "111222333", "444555666", "910000012345", start=lambda work: work())
        reply = json.dumps({"error": {"code": 190, "message": "secret-token 910000012345"}}).encode()
        with patch.object(whatsapp, "urlopen", side_effect=HTTPError("url", 401, "no", {}, io.BytesIO(reply))):
            sender.send("run", SAMPLE)
        self.assertEqual(sender.status("run")["reason"], "keys")
        for private in ("secret-token", "12345"):
            self.assertNotIn(private, self.out.getvalue())

    def test_template_is_created_once_then_reported(self):
        sender = self.sender({"data": []}, {"id": "1", "status": "PENDING", "category": "UTILITY"})
        self.assertEqual(sender.template(), "Template: created, PENDING")
        self.assertEqual(self.calls[1][1]["components"][0]["text"], BODY)
        sender = self.sender({"data": [{"name": "pehle_frost_alert", "language": "hi", "status": "APPROVED"}]})
        self.assertEqual(sender.template(), "Template: APPROVED")
        self.assertEqual(len(self.calls), 1)
        self.assertIn("190", self.sender({"error": 190}).template())

    def test_message_matches_the_alert_in_the_app(self):
        for deadline in ("2026-01-14T23:00:00+05:30", None):
            alert = {"action_by": deadline, "fields_at_risk": [{"crop": "potato"}, {"crop": "mustard"}, {"crop": "potato"}]}
            text = BODY
            for name, value in alert_values(alert).items():
                text = text.replace("{{" + name + "}}", value)
            at = deadline and datetime.fromisoformat(deadline)
            self.assertIn(farm_alert_hi(["potato", "mustard"], at), text)
        self.assertIn("यह एक अभ्यास है", BODY)
        self.assertIn("नकली डेटा", BODY)

    def twilio(self, *replies):
        self.calls, queue = [], list(replies)

        def call(path, body=None):
            self.calls.append((path, body))
            reply = queue.pop(0) if len(queue) > 1 else queue[0]
            if isinstance(reply, Exception):
                raise reply
            return reply
        return TwilioWhatsApp("AC1", "secret-token", "+15550000000", "+910000012345", call=call,
                              start=lambda work: work(), wait=lambda seconds: None)

    def test_twilio_is_chosen_by_name_and_needs_its_own_settings(self):
        good = {"PEHLE_WHATSAPP": "twilio", "TWILIO_ACCOUNT_SID": "AC1", "TWILIO_AUTH_TOKEN": "secret-token",
                "TWILIO_WHATSAPP_FROM": "whatsapp:+1 555 000 0000", "WHATSAPP_TO": "+91 00000 12345"}
        sender, note = from_settings(good)
        self.assertIsInstance(sender, TwilioWhatsApp)
        self.assertEqual((sender.sender, sender.recipient), ("+15550000000", "+910000012345"))
        self.assertNotIn("secret-token", note)
        for name in whatsapp.TWILIO_NAMES:
            self.assertIsNone(from_settings({**good, name: ""})[0])

    def test_twilio_says_delivered_only_after_twilio_does(self):
        sender = self.twilio({"sid": "SM1", "status": "queued"}, {"sid": "SM1", "status": "sent"},
                             {"sid": "SM1", "status": "delivered"})
        sender.send("run", SAMPLE)
        self.assertEqual(self.calls[0][1]["To"], "whatsapp:+910000012345")
        self.assertIn(SAMPLE["crops"], self.calls[0][1]["Body"])
        self.assertEqual(self.calls[1], ("/Messages/SM1.json", None))
        self.assertEqual(sender.status("run")["status"], "delivered")
        for later in ({"sid": "SM1", "status": "sent"}, OSError("offline")):
            sender = self.twilio({"sid": "SM1", "status": "queued"}, later)
            sender.send("run", SAMPLE)
            self.assertEqual(sender.status("run"),
                             {"channel": "whatsapp", "status": "accepted", "reason": None, "pending": False})

    def test_a_trial_sends_twilios_ready_made_message(self):
        sender = self.twilio({"sid": "SM1", "status": "delivered"})
        sender.content = "HX1"
        sender.send("run", SAMPLE)
        self.assertEqual(self.calls[0][1]["ContentSid"], "HX1")
        self.assertNotIn("Body", self.calls[0][1])

    def test_twilio_failures_give_a_plain_reason(self):
        for replies, reason in ((({"sid": "SM1", "status": "queued"},
                                  {"sid": "SM1", "status": "undelivered", "error_code": 63016}), "join"),
                                (({"error_code": 20003},), "keys"), ((OSError("offline"),), "other"), (({},), "other")):
            sender = self.twilio(*replies)
            sender.send("run", SAMPLE)
            self.assertEqual((sender.status("run")["status"], sender.status("run")["reason"]), ("failed", reason))

    def test_mac_messages_needs_only_the_phone_and_says_sent_not_delivered(self):
        sender, note = from_settings({"PEHLE_WHATSAPP": "imessage", "WHATSAPP_TO": "+91 00000 12345"})
        self.assertIsInstance(sender, MacMessages)
        self.assertNotIn("12345", note)
        self.assertIsNone(from_settings({"PEHLE_WHATSAPP": "sms", "WHATSAPP_TO": ""})[0])
        for result, status, reason in ((True, "accepted", None), (False, "failed", "mac"),
                                       (OSError("no osascript"), "failed", "mac")):
            calls = []

            def call(phone, text):
                calls.append((phone, text))
                if isinstance(result, Exception):
                    raise result
                return result
            sender = MacMessages("imessage", "+910000012345", call=call, start=lambda work: work())
            sender.send("run", SAMPLE)
            sender.send("run", SAMPLE)
            self.assertEqual(len(calls), 1)
            self.assertIn(SAMPLE["crops"], calls[0][1])
            self.assertNotRegex(calls[0][1], r"[*_]")
            self.assertEqual(sender.status("run"),
                             {"channel": "messages", "status": status, "reason": reason, "pending": False})

    def test_a_ready_message_goes_as_it_is(self):
        sender = self.twilio({"sid": "SM1", "status": "read"})
        sender.send("live", "Frost tonight")
        self.assertEqual(self.calls[0][1]["Body"], "Frost tonight")
        sender = self.sender(SENT)
        sender.send("live", "Frost tonight")
        self.assertEqual([body["text"]["body"] for _, body in self.calls], ["Frost tonight"])


if __name__ == "__main__":
    unittest.main()
