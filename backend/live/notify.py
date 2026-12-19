"""Alert emails, reminders and coordinator follow-up for live mode.

Email goes to every farmer (SES on AWS, the server terminal locally). On a local machine a new alert
can also go to one phone, set in .env (backend/whatsapp.py). The admin's pause switch stops every outgoing message; the app itself still shows risk.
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


def task_lines(tasks, lang):
    """Tonight's tasks as short lines, e.g. 'Cover the crop · Potato · finish by 1:00 AM'."""
    out = []
    for t in tasks or ():
        name = t.get("name") or t.get("field_id", "")
        if t.get("action") == "irrigate":
            span = f"{clock(t.get('start'))}–{clock(t.get('stop'))}"
            out.append(f"Light irrigation · {name} · {span}" if lang == "en" else f"हल्की सिंचाई · {name} · {span}")
        else:
            by = clock(t.get("by"))
            out.append(f"Cover the crop · {name} · finish by {by}" if lang == "en" else f"फसल ढकें · {name} · {by} तक")
    return out


def _parts(kind, lang, farm, alert, farmer=None, village=None, tasks=None):
    fields = ", ".join(alert.get("fields") or [])
    when = clock(alert.get("first_frost"))
    if lang == "en":
        subject, title, lines = {
            "alert": (f"Pehle: frost risk tonight on {farm['name']}", "Frost risk tonight",
                      [f"Frost risk tonight on {farm['name']} ({fields}), from about {when}.",
                       "Open Pehle to see what to do and when."]),
            "reminder": (f"Reminder - Pehle: frost risk tonight on {farm['name']}", "Reminder: frost risk tonight",
                         [f"Frost risk tonight on {farm['name']} ({fields}), from about {when}.",
                          "You have not opened tonight's alert yet."]),
            "cleared": (f"Pehle: frost risk has cleared on {farm['name']}", "Frost risk has cleared",
                        ["The latest forecast no longer shows frost on your fields tonight.",
                         "Check again later: forecasts can change."]),
            "coordinator": (f"Pehle: {farmer} has not read tonight's frost alert", "A farmer needs a call",
                            [f"{farmer} has not opened the frost alert for {farm['name']} in {village}.",
                             f"Risk from about {when} on {fields}. Please call them."]),
        }[kind]
        footer = "Advice is guidance only; check with your local agriculture office."
        button, tasks_title = "Open Pehle", "Tonight's plan"
    else:
        subject, title, lines = {
            "alert": (f"पहले: आज रात {farm['name']} पर पाले का खतरा", "आज रात पाले का खतरा",
                      [f"आज रात {farm['name']} ({fields}) पर लगभग {when} से पाले का खतरा है।",
                       "क्या और कब करना है, यह देखने के लिए पहले खोलें।"]),
            "reminder": (f"याद दिलाना - पहले: आज रात {farm['name']} पर पाले का खतरा", "याद दिलाना: आज रात पाले का खतरा",
                         [f"आज रात {farm['name']} ({fields}) पर लगभग {when} से पाले का खतरा है।",
                          "आपने आज रात की चेतावनी अभी तक नहीं खोली है।"]),
            "cleared": (f"पहले: {farm['name']} पर पाले का खतरा टल गया", "पाले का खतरा टल गया",
                        ["नए पूर्वानुमान में आज रात आपके खेतों पर पाला नहीं दिख रहा।",
                         "बाद में फिर देखें: पूर्वानुमान बदल सकता है।"]),
            "coordinator": (f"पहले: {farmer} ने आज रात की पाले की चेतावनी नहीं पढ़ी", "किसान को फ़ोन करें",
                            [f"{farmer} ने {village} में {farm['name']} की चेतावनी नहीं खोली है।",
                             f"{fields} पर लगभग {when} से खतरा। कृपया उन्हें फ़ोन करें।"]),
        }[kind]
        footer = "सलाह केवल मार्गदर्शन है; अपने स्थानीय कृषि कार्यालय से भी पूछें।"
        button, tasks_title = "पहले खोलें", "आज रात की योजना"
    notice = ""
    if alert.get("simulated"):
        subject = f"{'[Demo]' if lang == 'en' else '[अभ्यास]'} {subject}"
        practice = str(alert.get("source") or "").startswith("Practice")
        notice = (("Practice weather: a simulated cold night for training. Not a real warning." if practice
                   else "Test forecast. No real warning.") if lang == "en"
                  else "यह अभ्यास है। असली चेतावनी नहीं है।")
    todo = task_lines(tasks, lang) if kind in ("alert", "reminder", "coordinator") else []
    return {"subject": subject, "title": title, "lines": lines, "notice": notice, "tasks": todo,
            "tasks_title": tasks_title, "footer": footer, "button": button, "link": site_link()}


def alert_message(kind, lang, farm, alert, farmer=None, village=None, tasks=None):
    """(subject, plain text) in the reader's language. kind: alert, reminder, cleared or coordinator."""
    p = _parts(kind, lang, farm, alert, farmer, village, tasks)
    body = ([p["notice"]] if p["notice"] else []) + p["lines"]
    if p["tasks"]:
        body += ["", p["tasks_title"] + ":"] + [f"- {t}" for t in p["tasks"]]
    return p["subject"], "\n".join(body + ([p["link"]] if p["link"] else []) + ["", p["footer"]])


def alert_html(kind, lang, farm, alert, farmer=None, village=None, tasks=None):
    """The same message as a styled HTML email (the plain text stays the fallback)."""
    from .email_html import render
    p = _parts(kind, lang, farm, alert, farmer, village, tasks)
    return render(lang=lang, kind=kind, title=p["title"], lines=p["lines"], preheader=p["lines"][0],
                  notice=p["notice"], tasks=p["tasks"], tasks_title=p["tasks_title"],
                  button=(p["button"], p["link"]) if p["link"] else None, footer=p["footer"])


def code_html(code):
    """The sign-in code email, in English and Hindi (the code arrives before we know the language)."""
    from .email_html import render
    return render(lang="en", kind="code", title="Your Pehle sign-in code", code=code,
                  preheader=f"Your code is {code}. It works for 10 minutes.",
                  lines=["Type this code on the sign-in page. It works for 10 minutes.",
                         "साइन-इन पेज पर यह कोड लिखें। यह 10 मिनट तक चलेगा।"],
                  footer="If you did not ask for this code, ignore this email. "
                         "अगर आपने यह कोड नहीं माँगा, तो इस ईमेल को अनदेखा करें।")


def minutes_since(iso, now):
    return (now - datetime.fromisoformat(iso.replace("Z", "+00:00"))).total_seconds() / 60
