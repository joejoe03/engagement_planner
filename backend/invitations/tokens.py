"""Invitation link tokens.

The token is derived from the invitation id with a secret key (HMAC), so:
  * it can't be guessed or forged without the secret key,
  * we can rebuild the same link later to resend it,
  * the database only stores a hash of it (Invitation.token_hash), used for lookups.

If SECRET_KEY changes, every existing link stops working. Treat it as permanent.
"""

import base64
import hashlib
import hmac

from django.conf import settings


def build_token(invitation_id) -> str:
    digest = hmac.new(
        settings.SECRET_KEY.encode(), str(invitation_id).encode(), hashlib.sha256
    ).digest()
    return base64.urlsafe_b64encode(digest).rstrip(b"=").decode()


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()
