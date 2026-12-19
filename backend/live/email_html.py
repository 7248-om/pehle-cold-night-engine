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
}
FONT = "font-family:-apple-system,'Segoe UI',Roboto,'Noto Sans','Noto Sans Devanagari',Arial,sans-serif;"


def e(value):
    return escape(str(value), quote=True)


def render(*, lang, kind, title, lines, preheader="", notice="", tasks=(), tasks_title="", code="",
           button=None, footer=""):
    """One complete HTML email. `button` is (label, https URL) or None."""
    tone, soft = TONES.get(kind, TONES["alert"])
    parts = [
        f'<!doctype html><html lang="{e(lang)}"><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width,initial-scale=1">'
        f'<title>{e(title)}</title></head>'
        f'<body style="margin:0;padding:0;background:{PAGE};">',
        # Preview text that inbox lists show after the subject; hidden in the message itself.
        f'<div style="display:none;max-height:0;overflow:hidden;opacity:0;">{e(preheader)}</div>',
        f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:{PAGE};">'
        '<tr><td align="center" style="padding:24px 12px;">'
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" '
        f'style="max-width:600px;background:#ffffff;border:1px solid {LINE};border-radius:12px;'
        'border-collapse:separate;overflow:hidden;">',
        f'<tr><td style="background:{NIGHT};padding:16px 24px;{FONT}color:#ffffff;font-size:18px;font-weight:700;">'
        f'&#9790; Pehle <span style="font-weight:400;color:#cbd5e1;font-size:14px;">· पहले</span></td></tr>',
        f'<tr><td style="background:{tone};height:6px;line-height:6px;font-size:0;">&nbsp;</td></tr>',
        f'<tr><td style="padding:24px 24px 8px;{FONT}">'
        f'<h1 style="margin:0 0 12px;font-size:22px;line-height:1.3;color:{tone};">{e(title)}</h1>',
    ]
    if notice:
        parts.append(f'<p style="margin:0 0 16px;padding:10px 12px;border-radius:8px;background:#fef3c7;'
                     f'color:#3a2300;font-size:14px;line-height:1.5;font-weight:600;">{e(notice)}</p>')
    for line in lines:
        parts.append(f'<p style="margin:0 0 12px;font-size:16px;line-height:1.55;color:{INK};">{e(line)}</p>')
    if code:
        parts.append(f'<p style="margin:8px 0 16px;padding:14px;border-radius:10px;background:{soft};'
                     f'text-align:center;font-size:32px;font-weight:700;letter-spacing:8px;color:{INK};'
                     f'font-family:Menlo,Consolas,monospace;">{e(code)}</p>')
    if tasks:
        parts.append(f'<p style="margin:16px 0 8px;font-size:14px;font-weight:700;color:{INK};">{e(tasks_title)}</p>'
                     f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" '
                     f'style="border-collapse:collapse;">')
        for task in tasks:
            parts.append(f'<tr><td style="padding:10px 12px;border-left:4px solid {tone};background:{soft};'
                         f'font-size:15px;line-height:1.45;color:{INK};">{e(task)}</td></tr>'
                         '<tr><td style="height:6px;line-height:6px;font-size:0;">&nbsp;</td></tr>')
        parts.append('</table>')
    if button and str(button[1]).startswith("https://"):
        parts.append('<table role="presentation" cellpadding="0" cellspacing="0" style="margin:20px 0 8px;">'
                     f'<tr><td style="border-radius:8px;background:{BRAND};">'
                     f'<a href="{e(button[1])}" style="display:inline-block;padding:12px 22px;{FONT}'
                     'font-size:16px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:8px;">'
                     f'{e(button[0])}</a></td></tr></table>')
    parts.append('</td></tr>')
    if footer:
        parts.append(f'<tr><td style="padding:16px 24px 24px;border-top:1px solid {LINE};{FONT}'
                     f'font-size:13px;line-height:1.5;color:{MUTED};">{e(footer)}</td></tr>')
    parts.append('</table></td></tr></table></body></html>')
    return "".join(parts)
