import hashlib
from datetime import UTC, datetime, timedelta

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError

from app.config import settings

_hasher = PasswordHasher()
ALGO = "HS256"


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password_hash: str, password: str) -> bool:
    try:
        return _hasher.verify(password_hash, password)
    except (VerificationError, InvalidHashError):
        return False


def create_token(sub: int, purpose: str, expires: timedelta, **extra) -> str:
    payload = {"sub": str(sub), "purpose": purpose, "exp": datetime.now(UTC) + expires, **extra}
    return jwt.encode(payload, settings.secret_key, algorithm=ALGO)


def decode_token(token: str, purpose: str) -> dict:
    """Raises jwt.PyJWTError if the token is invalid, expired, or has the wrong purpose."""
    data = jwt.decode(token, settings.secret_key, algorithms=[ALGO])
    if data.get("purpose") != purpose:
        raise jwt.InvalidTokenError("wrong token purpose")
    return data


def password_fingerprint(password_hash: str) -> str:
    """Embedded in reset tokens so a token stops working once the password changes."""
    return hashlib.sha256(password_hash.encode()).hexdigest()[:16]
