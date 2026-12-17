"""Lambda entrypoint exposing the Pehle replay API routes."""

from __future__ import annotations

from typing import Any

from pehle_engine.api_service import PehleApiApp

DEFAULT_APP = PehleApiApp()


def handler(event: dict[str, Any], _context: Any = None, *, app: PehleApiApp | None = None) -> dict[str, Any]:
    """Handle API Gateway HTTP API v2 / REST events."""
    active_app = app or DEFAULT_APP
    return active_app.handle(event)
