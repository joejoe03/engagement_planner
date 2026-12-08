"""Tiny client for WaSender (https://wasenderapi.com/api-docs).

  POST /api/send-message   {"to": "+447700900123", "text": "..."}   ->  {"success": true, "data": {"msgId": 1}}
  GET  /api/status                                                  ->  {"status": "connected"}

Both use `Authorization: Bearer <the session's API key>`. Each admin has their own key.
Errors raised here carry a short, safe message: never the key, never the raw response.
"""

import requests
from django.conf import settings

TIMEOUT = 15  # seconds
MAX_MESSAGE = 200


class WaSenderError(Exception):
    """The message is safe to show to an admin."""


class WaSenderUnreachable(WaSenderError):
    pass


class WaSenderRateLimited(WaSenderError):
    def __init__(self, message, retry_after):
        super().__init__(message)
        self.retry_after = retry_after


def _call(method, path, api_key, json=None):
    try:
        response = requests.request(
            method,
            f"{settings.WASENDER_BASE_URL}{path}",
            json=json,
            headers={"Authorization": f"Bearer {api_key}", "Accept": "application/json"},
            timeout=TIMEOUT,
            allow_redirects=False,  # never forward the key to some other address
        )
    except requests.RequestException:
        raise WaSenderUnreachable("Could not reach WaSender.") from None
    try:
        body = response.json()
    except ValueError:
        body = {}
    if not isinstance(body, dict):
        body = {}
    return response, body


def _clean(text, fallback):
    return str(text or fallback)[:MAX_MESSAGE]


def get_status(api_key: str) -> str:
    """'connected', 'need_scan', 'disconnected', ... as reported by WaSender."""
    response, body = _call("GET", "/api/status", api_key)
    if response.status_code in (401, 403):
        raise WaSenderError("WaSender did not accept this API key.")
    if not response.ok:
        raise WaSenderError(_clean(body.get("message"), f"WaSender answered with an error ({response.status_code})."))
    status = body.get("status")
    return status if isinstance(status, str) else "unknown"


def send_text(api_key: str, to: str, text: str) -> str:
    """Sends one message. Returns WaSender's message id (as text)."""
    response, body = _call("POST", "/api/send-message", api_key, json={"to": to, "text": text})
    if response.status_code == 429:
        retry_after = body.get("retry_after")
        raise WaSenderRateLimited(
            "WaSender asked us to slow down.", retry_after if isinstance(retry_after, int) and retry_after > 0 else 60
        )
    if not response.ok or body.get("success") is False:
        raise WaSenderError(_clean(body.get("message"), f"WaSender answered with an error ({response.status_code})."))
    data = body.get("data")
    message_id = data.get("msgId") if isinstance(data, dict) else None
    return str(message_id) if message_id is not None else ""
