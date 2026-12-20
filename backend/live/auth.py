"""Email one-time-code sign-in and revocable sessions for live mode.

- Invited people sign in; farmers may also register themselves and wait for approval.
- Codes: 6 digits, stored only as an HMAC, valid 10 minutes, 5 tries, 3 codes per 15 minutes.
- Sessions: random bearer tokens, stored only as a SHA-256 hash, valid 12 hours, removed on sign-out.
- Mail: ConsoleMailer prints the code on this machine's server console (local development only).
  GmailMailer sends from a Gmail account on this machine, when .env has GMAIL_USER and GMAIL_APP_PASSWORD.
  SesMailer sends through Amazon SES when hosted. Nothing else is supported.
"""

import hashlib
import hmac
import os
import re
import secrets
import smtplib
import ssl
import sys
import time
from email.message import EmailMessage
from pathlib import Path

CODE_TTL = 10 * 60
CODE_TRIES = 5
CODES_PER_WINDOW = 3
CODE_WINDOW = 15 * 60
SESSION_TTL = 12 * 60 * 60
EMAIL = re.compile(r"[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,24}")


class AuthError(Exception):
    def __init__(self, status, code, message):
        super().__init__(message)
        self.status, self.code = status, code


def normal_email(value):
    if not isinstance(value, str) or not EMAIL.fullmatch(value.strip()):
        raise ValueError("Enter a valid email address.")
    return value.strip().lower()


def load_secret(folder):
    """PEHLE_LIVE_SECRET in the environment (hosted, from SSM), else a private file created once."""
    if os.environ.get("PEHLE_LIVE_SECRET"):
        return os.environ["PEHLE_LIVE_SECRET"].encode()
    path = Path(folder) / "secret"
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(secrets.token_hex(32))
        os.chmod(path, 0o600)
    return path.read_text().strip().encode()


class ConsoleMailer:
    """Local development only: the code appears in the server's own terminal, never in the browser."""
    kind = "console"

    def __init__(self, stream=None, outbox=None):
        self.stream = stream or sys.stderr
        self.outbox = Path(outbox) if outbox else None  # browser tests only: PEHLE_LIVE_OUTBOX
        self.sent = []
        self.html = []  # (email, html) of each notice, for tests and local previews

    def send_code(self, email, code):
        self.sent.append((email, code))
        if self.outbox:
            with self.outbox.open("a") as handle:
                handle.write(f"{email} {code}\n")
        print(f"[pehle live] sign-in code for {email}: {code} (valid 10 minutes)", file=self.stream, flush=True)

    def send_notice(self, email, subject, body, html=None):
        self.sent.append((email, subject))
        self.html.append((email, html))
        if self.outbox:
            with self.outbox.open("a") as handle:
                handle.write(f"{email} NOTICE {subject}\n")
        print(f"[pehle live] email to {email}: {subject}", file=self.stream, flush=True)


class GmailMailer(ConsoleMailer):
    """This machine only: real email through Gmail. Codes still print here too, as a backup."""
    kind = "gmail"
    made_up = re.compile(r"@(.+\.)?example(\.(com|org|net))?$")  # reserved names: no inbox exists

    def __init__(self, user, password, stream=None, connect=smtplib.SMTP_SSL):
        super().__init__(stream=stream)
        self.user, self.password, self.connect = user, password, connect

    def send_code(self, email, code):
        from .notify import code_email
        super().send_code(email, code)
        self._send(email, *code_email(code))

    def send_notice(self, email, subject, body, html=None):
        super().send_notice(email, subject, body, html)
        self._send(email, subject, body, html)

    def _send(self, email, subject, text, html=None):
        if self.made_up.search(email):
            return
        message = EmailMessage()
        message["Subject"], message["From"], message["To"] = subject, f"Pehle <{self.user}>", email
        message.set_content(text)
        if html:
            message.add_alternative(html, subtype="html")
        with self.connect("smtp.gmail.com", 465, timeout=15, context=ssl.create_default_context()) as server:
            server.login(self.user, self.password)
            server.send_message(message)


def local_mailer(settings, outbox=None):
    """(mailer, one line for the terminal). Browser tests set an outbox and never send real email."""
    user, password = settings.get("GMAIL_USER", "").strip(), "".join(settings.get("GMAIL_APP_PASSWORD", "").split())
    if outbox or not (user and password):
        return ConsoleMailer(outbox=outbox), "Email: off. Sign-in codes print here only."
    if not EMAIL.fullmatch(user):
        return ConsoleMailer(), "Email: off. GMAIL_USER in .env must be a full email address."
    return GmailMailer(user, password), "Email: ON through Gmail. Codes and alerts go to real inboxes, and also print here."


class SesMailer:
    kind = "ses"

    def __init__(self, client, sender):
        self.client, self.sender = client, sender

    def send_code(self, email, code):
        from .notify import code_email
        self._send(email, *code_email(code))

    def send_notice(self, email, subject, body, html=None):
        self._send(email, subject, body, html)

    def _send(self, email, subject, text, html=None):
        body = {"Text": {"Data": text, "Charset": "UTF-8"}}
        if html:
            body["Html"] = {"Data": html, "Charset": "UTF-8"}
        self.client.send_email(Source=self.sender, Destination={"ToAddresses": [email]},
                               Message={"Subject": {"Data": subject, "Charset": "UTF-8"}, "Body": body})


class Auth:
    def __init__(self, store, secret, mailer, clock=time.time, codes_per_window=CODES_PER_WINDOW):
        self.store, self.secret, self.mailer, self.clock = store, secret, mailer, clock
        self.codes_per_window = codes_per_window

    def _digest(self, email, code):
        return hmac.new(self.secret, f"{email}:{code}".encode(), hashlib.sha256).hexdigest()

    def request_code(self, email, may_sign_in):
        """Same answer whether or not the address may sign in, so addresses cannot be probed."""
        email = normal_email(email)
        if not may_sign_in(email):
            return
        now = self.clock()
        row = self.store.get("LIVE#LOGIN", email) or {"sent": []}
        recent = [t for t in row.get("sent", []) if now - t < CODE_WINDOW]
        if len(recent) >= self.codes_per_window:
            raise AuthError(429, "TOO_MANY_CODES", "Too many codes. Wait 15 minutes and try again.")
        code = f"{secrets.randbelow(10**6):06d}"
        self.store.put({"pk": "LIVE#LOGIN", "sk": email, "digest": self._digest(email, code),
                        "tries": 0, "sent": recent + [now], "code_expires": now + CODE_TTL,
                        "expires_at": int(now + CODE_WINDOW)})
        try:
            self.mailer.send_code(email, code)
        except Exception as error:  # for example an address SES may not send to yet
            self.store.put({"pk": "LIVE#LOGIN", "sk": email, "sent": recent, "expires_at": int(now + CODE_WINDOW)})
            print("[pehle live] sign-in email failed:", type(error).__name__, file=sys.stderr, flush=True)
            raise AuthError(502, "EMAIL_FAILED", "We could not send the email to this address. "
                            "Ask your coordinator to add it, then try again.") from None

    def verify(self, email, code, finish):
        """`finish(email)` returns the user to sign in (creating it for a new registration) or None."""
        email = normal_email(email)
        if not isinstance(code, str) or not re.fullmatch(r"\d{6}", code.strip()):
            raise AuthError(400, "INVALID_INPUT", "Enter the 6-digit code.")
        now = self.clock()
        row = self.store.get("LIVE#LOGIN", email)
        wrong = AuthError(401, "WRONG_CODE", "That code is wrong or has expired. Ask for a new one.")
        if not row or "digest" not in row or row["code_expires"] <= now or row["tries"] >= CODE_TRIES:
            raise wrong
        if not hmac.compare_digest(row["digest"], self._digest(email, code.strip())):
            row["tries"] += 1
            self.store.put(row)
            raise wrong
        self.store.put({"pk": "LIVE#LOGIN", "sk": email, "sent": row["sent"],
                        "expires_at": row["expires_at"]})
        user = finish(email)
        if not user:
            raise wrong
        return self.start(user["user_id"]), user

    def start(self, user_id):
        """A new session for someone already checked."""
        now, token = self.clock(), secrets.token_urlsafe(32)
        self.store.put({"pk": "LIVE#SESSION", "sk": hashlib.sha256(token.encode()).hexdigest(),
                        "user_id": user_id, "created_at": int(now),
                        "expires_at": int(now + SESSION_TTL)})
        return token

    def session(self, authorization):
        if not isinstance(authorization, str) or not authorization.startswith("Bearer "):
            return None
        row = self.store.get("LIVE#SESSION", hashlib.sha256(authorization[7:].encode()).hexdigest())
        if not row or row["expires_at"] <= self.clock():
            return None
        return row

    def sign_out(self, authorization):
        if isinstance(authorization, str) and authorization.startswith("Bearer "):
            self.store.delete("LIVE#SESSION", hashlib.sha256(authorization[7:].encode()).hexdigest())
