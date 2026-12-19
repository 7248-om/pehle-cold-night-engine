"""Alert emails, reminders and coordinator follow-up for live mode.

Email is the only outgoing channel today (SES on AWS, the server terminal locally). WhatsApp and SMS
are not built. The admin's pause switch stops every outgoing message; the app itself still shows risk.
The Hindi wording has not been reviewed by a fluent speaker yet.
"""

import os
from datetime import datetime

DEFAULTS = {"email_alerts": True, "reminder_minutes": 30, "coordinator_minutes": 60, "paused": False,
            "paused_reason": ""}
LIMITS = {"reminder_minutes": (10, 240), "coordinator_minutes": (15, 480)}


def site_link():
    base = os.environ.get("PEHLE_SITE_URL", "").rstrip("/")
    return f"{base}/?app=live" if base else ""


def clock(iso):
    """'2026-12-18T23:00:00+05:30' → '11:00 PM'."""
    try:
        return datetime.fromisoformat(iso).strftime("%I:%M %p").lstrip("0")
    except (TypeError, ValueError):
        return "tonight"


def alert_message(kind, lang, farm, alert, farmer=None, village=None):
    """(subject, body) in the reader's language. kind: alert, reminder or coordinator."""
    fields = ", ".join(alert.get("fields") or [])
    when = clock(alert.get("first_frost"))
    link = site_link()
    if lang == "en":
        subject, lines = {
            "alert": (f"Pehle: frost risk tonight on {farm['name']}",
                      [f"Frost risk tonight on {farm['name']} ({fields}), from about {when}.",
                       "Open Pehle to see what to do and when."]),
            "reminder": (f"Reminder - Pehle: frost risk tonight on {farm['name']}",
                         [f"Frost risk tonight on {farm['name']} ({fields}), from about {when}.",
                          "You have not opened tonight's alert yet."]),
            "cleared": (f"Pehle: frost risk has cleared on {farm['name']}",
                        ["The latest forecast no longer shows frost on your fields tonight.",
                         "Check again later: forecasts can change."]),
            "coordinator": (f"Pehle: {farmer} has not read tonight's frost alert",
                            [f"{farmer} has not opened the frost alert for {farm['name']} in {village}.",
                             f"Risk from about {when} on {fields}. Please call them."]),
        }[kind]
        footer = "Advice is guidance only; check with your local agriculture office."
    else:
        subject, lines = {
            "alert": (f"पहले: आज रात {farm['name']} पर पाले का खतरा",
                      [f"आज रात {farm['name']} ({fields}) पर लगभग {when} से पाले का खतरा है।",
                       "क्या और कब करना है, यह देखने के लिए पहले खोलें।"]),
            "reminder": (f"याद दिलाना - पहले: आज रात {farm['name']} पर पाले का खतरा",
                         [f"आज रात {farm['name']} ({fields}) पर लगभग {when} से पाले का खतरा है।",
                          "आपने आज रात की चेतावनी अभी तक नहीं खोली है।"]),
            "cleared": (f"पहले: {farm['name']} पर पाले का खतरा टल गया",
                        ["नए पूर्वानुमान में आज रात आपके खेतों पर पाला नहीं दिख रहा।",
                         "बाद में फिर देखें: पूर्वानुमान बदल सकता है।"]),
            "coordinator": (f"पहले: {farmer} ने आज रात की पाले की चेतावनी नहीं पढ़ी",
                            [f"{farmer} ने {village} में {farm['name']} की चेतावनी नहीं खोली है।",
                             f"{fields} पर लगभग {when} से खतरा। कृपया उन्हें फ़ोन करें।"]),
        }[kind]
        footer = "सलाह केवल मार्गदर्शन है; अपने स्थानीय कृषि कार्यालय से भी पूछें।"
    if alert.get("simulated"):
        prefix = "[Demo]" if lang == "en" else "[अभ्यास]"
        subject = f"{prefix} {subject}"
        practice = str(alert.get("source") or "").startswith("Practice")
        lines.insert(0, ("Practice weather: a simulated cold night for training. Not a real warning." if practice
                         else "Test forecast. No real warning.") if lang == "en"
                     else "यह अभ्यास है। असली चेतावनी नहीं है।")
    return subject, "\n".join(lines + ([link] if link else []) + ["", footer])


def minutes_since(iso, now):
    return (now - datetime.fromisoformat(iso.replace("Z", "+00:00"))).total_seconds() / 60
