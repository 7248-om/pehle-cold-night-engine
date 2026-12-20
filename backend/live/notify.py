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
        subject = f"{'[Practice]' if lang == 'en' else '[अभ्यास]'} {subject}"
        practice = str(alert.get("source") or "").startswith("Practice")
        notice = (("Practice weather: a simulated cold night for training. Not a real warning." if practice
                   else "Test forecast. No real warning.") if lang == "en"
                  else "यह अभ्यास है। असली चेतावनी नहीं है।")
    todo = task_lines(tasks, lang) if kind in ("alert", "reminder", "coordinator") else []
    return {"subject": subject, "title": title, "lines": lines, "notice": notice, "tasks": todo,
            "tasks_title": tasks_title, "footer": footer, "button": button, "link": site_link()}


def both(lang):
    """The reader's language first, then the other, so whoever opens the email can read it."""
    return ("en", "hi") if lang == "en" else ("hi", "en")


def plain(part, lead=()):
    """One language's part as plain text."""
    body = ([part["notice"]] if part.get("notice") else []) + [*lead, *part["lines"]]
    if part.get("tasks"):
        body += ["", part["tasks_title"] + ":"] + [f"- {t}" for t in part["tasks"]]
    return "\n".join(body + ([part["link"]] if part.get("link") else []) + ["", part["footer"]])


DIVIDER = "\n\n----------\n\n"


def alert_message(kind, lang, farm, alert, farmer=None, village=None, tasks=None):
    """(subject, plain text) in one language, for the app. kind: alert, reminder, cleared or coordinator."""
    p = _parts(kind, lang, farm, alert, farmer, village, tasks)
    return p["subject"], plain(p)


def alert_email(kind, lang, farm, alert, farmer=None, village=None, tasks=None):
    """(subject, plain text, HTML) with both languages, the reader's own first."""
    from .email_html import render
    parts = [{**_parts(kind, one, farm, alert, farmer, village, tasks), "lang": one} for one in both(lang)]
    return (f"{parts[0]['subject']} · {parts[1]['title']}", DIVIDER.join(plain(p) for p in parts), render(kind, parts))


ROLE_NAMES = {"farmer": ("a farmer", "किसान"), "coordinator": ("a coordinator", "समन्वयक"),
              "admin": ("an admin", "एडमिन")}


def _invite_part(lang, person, inviter, place):
    role, link = ROLE_NAMES[person["role"]][lang == "hi"], site_link()
    if lang == "hi":
        return {"lang": "hi", "subject": "पहले में आपको जोड़ा गया है", "title": f"नमस्ते {person['name']}", "lines": [
            f"{inviter} ने आपको {'(' + place + ') ' if place else ''}{role} के रूप में Pehle में जोड़ा है।",
            "Pehle पाले वाली रात से पहले चेतावनी देता है और बताता है कि कौन सा खेत कैसे बचाएँ।",
            f"साइन इन करने के लिए Pehle खोलें और यह ईमेल लिखें: {person['email']}। हर बार 6 अंकों का कोड आएगा; पासवर्ड नहीं है।"],
            "footer": "अगर आपको इसकी उम्मीद नहीं थी, तो इस ईमेल को अनदेखा करें।", "button": "पहले खोलें", "link": link}
    return {"lang": "en", "subject": "You have been added to Pehle", "title": f"Hello {person['name']}", "lines": [
        f"{inviter} added you to Pehle as {role}{' for ' + place if place else ''}.",
        "Pehle warns you before a frost night and helps you decide which field to protect, and how.",
        f"To sign in, open Pehle and enter this email: {person['email']}. "
        "You get a 6-digit code each time; there is no password."],
        "footer": "If you did not expect this, ignore this email.", "button": "Open Pehle", "link": link}


def invite_message(person, inviter, villages=()):
    """(subject, plain text, HTML) telling someone an account was made for them, in both languages.

    No code or secret inside: signing in still needs the one-time code sent to their own address.
    """
    from .email_html import render
    parts = [_invite_part(one, person, inviter, ", ".join(villages)) for one in both(person.get("language", "hi"))]
    text = DIVIDER.join(plain(p, lead=[p["title"] + ","]) for p in parts)
    return " · ".join(p["subject"] for p in parts), text, render("invite", parts)


def code_email(code):
    """(subject, plain text, HTML) of the sign-in code email, in English and Hindi."""
    from .email_html import render
    parts = [{"lang": "en", "title": "Your Pehle sign-in code", "preheader": f"Your code is {code}. It works for 10 minutes.",
              "lines": ["Type this code on the sign-in page. It works for 10 minutes."],
              "footer": "If you did not ask for this code, ignore this email."},
             {"lang": "hi", "title": "आपका Pehle साइन-इन कोड",
              "lines": ["ऊपर दिया कोड साइन-इन पेज पर लिखें। यह 10 मिनट तक चलेगा।"],
              "footer": "अगर आपने यह कोड नहीं माँगा, तो इस ईमेल को अनदेखा करें।"}]
    text = (f"Your Pehle sign-in code is {code}. It is valid for 10 minutes. If you did not ask for it, ignore this email."
            f"{DIVIDER}आपका Pehle साइन-इन कोड {code} है। यह 10 मिनट तक चलेगा। अगर आपने यह कोड नहीं माँगा, तो इस ईमेल को अनदेखा करें।")
    return "Pehle sign-in code · साइन-इन कोड", text, render("code", parts, code=code)


def minutes_since(iso, now):
    return (now - datetime.fromisoformat(iso.replace("Z", "+00:00"))).total_seconds() / 60
