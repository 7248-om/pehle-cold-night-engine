"""Local-only record of AWS SDK calls made against the Moto emulator.

Keeps service, operation, HTTP status and error codes. Never keeps request or
response items, keys or contact fields. Not packaged into the Lambda build.
"""

from collections import deque
from datetime import datetime, timezone
from threading import Lock
from urllib.parse import parse_qs

SERVICES = {"dynamodb": "DynamoDB", "s3": "S3"}


class SdkTrace:
    def __init__(self, size=500):
        self._entries = deque(maxlen=size)
        self._seq = 0
        self._lock = Lock()

    def attach(self, *clients):
        for client in clients:
            service = SERVICES.get(client.meta.service_model.service_name,
                                   client.meta.service_model.service_name)
            client.meta.events.register(
                "after-call.*.*",
                lambda model, http_response, parsed, _service=service, **kw:
                    self.record(_service, model.name, http_response.status_code, parsed))

    def record(self, service, operation, status, parsed):
        error = (parsed or {}).get("Error", {}).get("Code")
        reasons = [r.get("Code") for r in (parsed or {}).get("CancellationReasons", [])
                   if r.get("Code") not in (None, "None")]
        with self._lock:
            self._seq += 1
            self._entries.append({
                "seq": self._seq,
                "at": datetime.now(timezone.utc).isoformat(timespec="milliseconds"),
                "service": service,
                "operation": operation,
                "status": status,
                "error": error,
                "reasons": reasons,
            })

    def since(self, seq):
        """Return every kept call after seq. truncated means older calls fell out of the buffer."""
        with self._lock:
            entries = [dict(e) for e in self._entries if e["seq"] > seq]
            oldest = self._entries[0]["seq"] if self._entries else self._seq + 1
            return {"emulator": "Moto", "simulated": True, "last": self._seq,
                    "entries": entries, "truncated": seq + 1 < oldest}


def parse_since(query):
    """Validate the trace query string. Returns a non-negative int or raises ValueError."""
    args = parse_qs(query, keep_blank_values=True)
    if set(args) - {"since"} or any(len(v) != 1 for v in args.values()):
        raise ValueError("Expected an optional since parameter")
    value = args.get("since", ["0"])[0]
    if not value.isdigit() or len(value) > 12:
        raise ValueError("since must be a non-negative integer")
    return int(value)
