"""E-mails para o comprador quando a loja muda a situação do pedido (usa o Gmail da API Java)."""

from __future__ import annotations

import html
import logging
import smtplib
import ssl
from email.message import EmailMessage
from email.utils import parseaddr

from .config import get_settings

log = logging.getLogger("urbanshop.mail")


def _layout(title: str, text: str, button: str, link: str) -> str:
    return f"""
<div style="background:#000;padding:40px 16px;font-family:Arial,Helvetica,sans-serif">
  <div style="max-width:520px;margin:0 auto;background:#0f0f0f;border:1px solid #2a2a2a;border-radius:14px;padding:32px;color:#f4f3ef">
    <div style="font-size:22px;font-weight:900">Urban<span style="font-weight:300">Shop</span><span style="color:#c8a75e">.</span></div>
    <h1 style="font-size:22px;margin:28px 0 8px">{title}</h1>
    <p style="color:#bdbcb8;line-height:1.6;margin:0 0 24px">{text}</p>
    <a href="{html.escape(link, quote=True)}" style="display:inline-block;background:#c8a75e;color:#000;text-decoration:none;font-weight:700;padding:14px 26px;border-radius:999px">{button}</a>
  </div>
</div>"""


def send_status_email(to: str, name: str, number: str, title: str, text: str) -> None:
    """Roda em segundo plano. Sem e-mail configurado, só registra no console."""
    s = get_settings()
    link = f"{s.frontend_url}/pedido/{number}"
    if not s.mail_host or not s.mail_username or not to:
        log.warning("[DEV] E-mail não configurado. Pedido %s para %s: %s", number, to, title)
        return
    first = html.escape((name or "").split(" ")[0])
    msg = EmailMessage()
    msg["Subject"] = f"{title} · Pedido {number}"
    msg["From"] = s.mail_from or s.mail_username
    msg["To"] = to
    msg.set_content(f"Olá, {first}! {text}\nAcompanhe: {link}")
    msg.add_alternative(_layout(f"{title}, {first}!", text, "Acompanhar pedido", link), subtype="html")
    try:
        with smtplib.SMTP(s.mail_host, s.mail_port, timeout=20) as smtp:
            smtp.starttls(context=ssl.create_default_context())
            smtp.login(s.mail_username, s.mail_password)
            smtp.send_message(msg, from_addr=parseaddr(s.mail_username)[1])
        log.info("E-mail de status enviado: pedido %s (%s)", number, title)
    except (smtplib.SMTPException, OSError) as exc:
        log.error("Falha ao enviar e-mail do pedido %s: %s", number, exc)
