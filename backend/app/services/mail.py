import logging
import smtplib
from email.message import EmailMessage

from app.config import settings

log = logging.getLogger("learnsphere.mail")
OUTBOX: list[dict] = []  # inspected by tests / dev tooling


def send_mail(to: str, subject: str, body: str) -> None:
    OUTBOX.append({"to": to, "subject": subject, "body": body})
    del OUTBOX[:-50]
    if not settings.smtp_host:
        log.warning("EMAIL (console mode) to=%s subject=%s\n%s", to, subject, body)
        print(f"\n===== EMAIL to {to} | {subject} =====\n{body}\n=====\n", flush=True)
        return
    msg = EmailMessage()
    msg["From"], msg["To"], msg["Subject"] = settings.mail_from, to, subject
    msg.set_content(body)
    try:
        with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=10) as s:
            s.starttls()
            if settings.smtp_user:
                s.login(settings.smtp_user, settings.smtp_password)
            s.send_message(msg)
    except Exception:
        log.exception("failed to send email to %s", to)
