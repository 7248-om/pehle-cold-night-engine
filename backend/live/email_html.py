"""HTML versions of live-mode emails, sent next to the plain text (which stays the fallback).

Email apps are not browsers: styles are inline on each element, layout is a 600 px table, there is
no JavaScript, no web font and no image the message depends on. Every value that people typed
(farm, field, person and village names) is escaped, so a name cannot add markup to an email.
"""

from html import escape

INK, MUTED, LINE, PAGE = "#0f172a", "#475569", "#e2e8f0", "#f1f5f9"
NIGHT, BRAND = "#071521", "#0f766e"
TONES = {  # header strip and accent colour per kind of message
    "alert": ("#be123c", "#ffe4e6"),
    "reminder": ("#be123c", "#ffe4e6"),
    "coordinator": ("#b45309", "#fef3c7"),
    "cleared": ("#15803d", "#dcfce7"),
    "code": (BRAND, "#ccfbf1"),
    "invite": (BRAND, "#ccfbf1"),
}
FONT = "font-family:-apple-system,'Segoe UI',Roboto,'Noto Sans','Noto Sans Devanagari',Arial,sans-serif;"


def e(value):
    return escape(str(value), quote=True)


def section_html(part, kind, code="", first=True):
    """One language's part of the email. Its own lang attribute lets screen readers switch voice."""
    tone, soft = TONES.get(kind, TONES["alert"])
    size, rule = ("22px", "") if first else ("18px", f"border-top:1px solid {LINE};")
    out = [f'<tr><td lang="{e(part["lang"])}" style="padding:24px 24px 16px;{rule}{FONT}">'
           f'<h1 style="margin:0 0 12px;font-size:{size};line-height:1.3;color:{tone};">{e(part["title"])}</h1>']
    if part.get("notice"):
        out.append(f'<p style="margin:0 0 16px;padding:10px 12px;border-radius:8px;background:#fef3c7;'
                   f'color:#3a2300;font-size:14px;line-height:1.5;font-weight:600;">{e(part["notice"])}</p>')
    for line in part["lines"]:
        out.append(f'<p style="margin:0 0 12px;font-size:16px;line-height:1.55;color:{INK};">{e(line)}</p>')
    if code and first:
        out.append(f'<p style="margin:8px 0 8px;padding:14px;border-radius:10px;background:{soft};'
                   f'text-align:center;font-size:32px;font-weight:700;letter-spacing:8px;color:{INK};'
                   f'font-family:Menlo,Consolas,monospace;">{e(code)}</p>')
    if part.get("tasks"):
        out.append(f'<p style="margin:16px 0 8px;font-size:14px;font-weight:700;color:{INK};">{e(part["tasks_title"])}</p>'
                   '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">')
        for task in part["tasks"]:
            out.append(f'<tr><td style="padding:10px 12px;border-left:4px solid {tone};background:{soft};'
                       f'font-size:15px;line-height:1.45;color:{INK};">{e(task)}</td></tr>'
                       '<tr><td style="height:6px;line-height:6px;font-size:0;">&nbsp;</td></tr>')
        out.append('</table>')
    if str(part.get("link") or "").startswith("https://"):
        out.append('<table role="presentation" cellpadding="0" cellspacing="0" style="margin:16px 0 8px;">'
                   f'<tr><td style="border-radius:8px;background:{BRAND};">'
                   f'<a href="{e(part["link"])}" style="display:inline-block;padding:12px 22px;{FONT}'
                   'font-size:16px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:8px;">'
                   f'{e(part["button"])}</a></td></tr></table>')
    if part.get("footer"):
        out.append(f'<p style="margin:12px 0 0;font-size:13px;line-height:1.5;color:{MUTED};">{e(part["footer"])}</p>')
    out.append('</td></tr>')
    return "".join(out)


def render(kind, parts, code=""):
    """One complete HTML email. `parts` holds the reader's own language first, then the other one."""
    tone, _ = TONES.get(kind, TONES["alert"])
    own = parts[0]
    return "".join([
        f'<!doctype html><html lang="{e(own["lang"])}"><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width,initial-scale=1">'
        f'<title>{e(own["title"])}</title></head>'
        f'<body style="margin:0;padding:0;background:{PAGE};">',
        # Preview text that inbox lists show after the subject; hidden in the message itself.
        f'<div style="display:none;max-height:0;overflow:hidden;opacity:0;">{e(own.get("preheader") or own["lines"][0])}</div>',
        f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:{PAGE};">'
        '<tr><td align="center" style="padding:24px 12px;">'
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" '
        f'style="max-width:600px;background:#ffffff;border:1px solid {LINE};border-radius:12px;'
        'border-collapse:separate;overflow:hidden;">',
        f'<tr><td style="background:{NIGHT};padding:16px 24px;{FONT}color:#ffffff;font-size:18px;font-weight:700;">'
        '&#9790; Pehle <span style="font-weight:400;color:#cbd5e1;font-size:14px;">· पहले</span></td></tr>',
        f'<tr><td style="background:{tone};height:6px;line-height:6px;font-size:0;">&nbsp;</td></tr>',
        *(section_html(part, kind, code, first=i == 0) for i, part in enumerate(parts)),
        '</table></td></tr></table></body></html>'])
