from datetime import timedelta

import jwt
from fastapi import APIRouter, Cookie, Depends, HTTPException, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.deps import get_current_user, get_db
from app.models import User
from app.ratelimit import rate_limit
from app.schemas import (
    AuthOut,
    EmailIn,
    LoginIn,
    PasswordChange,
    RegisterIn,
    ResetIn,
    TokenIn,
    UserOut,
)
from app.security import (
    create_token,
    decode_token,
    hash_password,
    password_fingerprint,
    verify_password,
)
from app.services.mail import send_mail

router = APIRouter(prefix="/auth", tags=["auth"])
COOKIE = "ls_refresh"


def _access(user: User) -> str:
    return create_token(user.id, "access", timedelta(minutes=settings.access_token_minutes), role=user.role)


def _set_refresh(resp: Response, user: User) -> None:
    token = create_token(
        user.id, "refresh", timedelta(days=settings.refresh_token_days), ver=user.token_version
    )
    resp.set_cookie(
        COOKIE,
        token,
        httponly=True,
        secure=settings.cookie_secure,
        samesite=settings.cookie_samesite,
        max_age=settings.refresh_token_days * 86400,
        path="/auth",
    )


def _auth_out(user: User, resp: Response) -> AuthOut:
    _set_refresh(resp, user)
    return AuthOut(access_token=_access(user), user=UserOut.model_validate(user))


def _send_verification(user: User) -> None:
    token = create_token(user.id, "verify", timedelta(days=2))
    link = f"{settings.frontend_url}/verify-email?token={token}"
    send_mail(
        user.email, "Verify your LearnSphere email", f"Hi {user.name},\n\nConfirm your email:\n{link}\n"
    )


@router.post(
    "/register", response_model=AuthOut, status_code=201, dependencies=[Depends(rate_limit("register", 10))]
)
def register(body: RegisterIn, response: Response, db: Session = Depends(get_db)):
    email = body.email.lower()
    if db.scalar(select(User).where(User.email == email)):
        raise HTTPException(status.HTTP_409_CONFLICT, "Email already registered")
    user = User(email=email, name=body.name.strip(), password_hash=hash_password(body.password))
    db.add(user)
    db.commit()
    _send_verification(user)
    return _auth_out(user, response)


@router.post("/login", response_model=AuthOut, dependencies=[Depends(rate_limit("login", 10))])
def login(body: LoginIn, response: Response, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.email == body.email.lower()))
    if not user or not verify_password(user.password_hash, body.password):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid email or password")
    if not user.is_active:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "This account has been disabled")
    return _auth_out(user, response)


@router.post("/refresh", response_model=AuthOut)
def refresh(response: Response, ls_refresh: str | None = Cookie(default=None), db: Session = Depends(get_db)):
    if not ls_refresh:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "No session")
    try:
        data = decode_token(ls_refresh, "refresh")
    except jwt.PyJWTError:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Session expired") from None
    user = db.get(User, int(data["sub"]))
    if not user or not user.is_active or data.get("ver") != user.token_version:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Session expired")
    return _auth_out(user, response)  # rotates the refresh cookie


@router.post("/logout", status_code=204)
def logout(response: Response):
    response.delete_cookie(COOKIE, path="/auth")


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(get_current_user)):
    return user


@router.post("/forgot-password", dependencies=[Depends(rate_limit("forgot", 5))])
def forgot_password(body: EmailIn, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.email == body.email.lower()))
    if user and user.is_active:
        token = create_token(
            user.id, "reset", timedelta(hours=1), pw=password_fingerprint(user.password_hash)
        )
        link = f"{settings.frontend_url}/reset-password?token={token}"
        send_mail(
            user.email,
            "Reset your LearnSphere password",
            f"Use this link within 1 hour to choose a new password:\n{link}\n\nIgnore this if it wasn't you.",
        )
    # same answer either way → no account enumeration
    return {"message": "If that email is registered, a reset link has been sent."}


@router.post("/reset-password")
def reset_password(body: ResetIn, db: Session = Depends(get_db)):
    try:
        data = decode_token(body.token, "reset")
    except jwt.PyJWTError:
        raise HTTPException(400, "Reset link is invalid or has expired") from None
    user = db.get(User, int(data["sub"]))
    if not user or data.get("pw") != password_fingerprint(user.password_hash):
        raise HTTPException(400, "Reset link is invalid or has expired")
    user.password_hash = hash_password(body.password)
    user.token_version += 1  # signs out every existing session
    db.commit()
    return {"message": "Password updated. You can now sign in."}


@router.post("/verify-email")
def verify_email(body: TokenIn, db: Session = Depends(get_db)):
    try:
        data = decode_token(body.token, "verify")
    except jwt.PyJWTError:
        raise HTTPException(400, "Verification link is invalid or has expired") from None
    user = db.get(User, int(data["sub"]))
    if not user:
        raise HTTPException(400, "Verification link is invalid or has expired")
    user.is_verified = True
    db.commit()
    return {"message": "Email verified."}


@router.post("/resend-verification", dependencies=[Depends(rate_limit("resend", 3))])
def resend_verification(user: User = Depends(get_current_user)):
    if user.is_verified:
        return {"message": "Already verified."}
    _send_verification(user)
    return {"message": "Verification email sent."}


@router.post("/change-password", status_code=204)
def change_password(
    body: PasswordChange, user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    if not verify_password(user.password_hash, body.current_password):
        raise HTTPException(400, "Current password is incorrect")
    user.password_hash = hash_password(body.new_password)
    user.token_version += 1
    db.commit()
