"""Encrypts WhatsApp session keys before they go into the database.

A session key lets anyone send WhatsApp messages from that admin's number, so it is never stored
or logged in plain text and never sent back to the browser. Fernet = AES-128-CBC + HMAC.
Set WHATSAPP_ENCRYPTION_KEY in production: if it is lost, admins must reconnect their numbers.
"""

import base64
import hashlib

from cryptography.fernet import Fernet, InvalidToken
from django.conf import settings


def _fernet() -> Fernet:
    secret = settings.WHATSAPP_ENCRYPTION_KEY or settings.SECRET_KEY
    key = base64.urlsafe_b64encode(hashlib.sha256(f"whatsapp-session-key:{secret}".encode()).digest())
    return Fernet(key)


def encrypt(value: str) -> str:
    return _fernet().encrypt(value.encode()).decode()


def decrypt(value: str) -> str:
    try:
        return _fernet().decrypt(value.encode()).decode()
    except InvalidToken:
        raise ValueError("The stored WhatsApp key cannot be decrypted. Reconnect the number.") from None
