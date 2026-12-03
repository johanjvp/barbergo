"""
Formulario público de contacto.

El mensaje se envía por correo a CONTACT_EMAIL (o ADMIN_NOTIFY_EMAIL).
Usa la misma configuración de correo que las reservas (Resend o SMTP).
"""

import os

from fastapi import APIRouter, HTTPException, Request, status
from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.core.rate_limit import check_rate_limit, client_ip
from app.services.notification_service import NotificationService, _e, _layout


router = APIRouter(prefix="/contact", tags=["Contacto"])


class ContactMessage(BaseModel):

    model_config = ConfigDict(str_strip_whitespace=True)

    name: str = Field(min_length=2, max_length=100)
    email: EmailStr
    phone: str | None = Field(default=None, max_length=30)
    subject: str = Field(min_length=2, max_length=120)
    message: str = Field(min_length=10, max_length=2000)

    # Campo trampa: las personas no lo ven, los bots suelen rellenarlo.
    website: str = Field(default="", max_length=200)


@router.post("", status_code=status.HTTP_204_NO_CONTENT)
def send_contact_message(data: ContactMessage, request: Request):

    check_rate_limit(f"contact:{client_ip(request)}", max_hits=5, window_seconds=3600)

    if data.website:
        return

    recipient = os.getenv("CONTACT_EMAIL") or os.getenv("ADMIN_NOTIFY_EMAIL")

    subject = " ".join(data.subject.split())  # sin saltos de línea en el asunto

    body = _layout(
        "Nuevo mensaje de contacto",
        _e(data.message).replace("\n", "<br>"),
        rows=[
            ("Nombre", data.name),
            ("Correo", data.email),
            ("Celular", data.phone or ""),
            ("Asunto", subject),
        ],
        cta=("Responder", f"mailto:{data.email}"),
    )

    # Se envía en la misma petición: solo confirmamos si de verdad salió.
    if not NotificationService.send(recipient, f"Contacto: {subject} · BarberGo", body):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="No pudimos enviar tu mensaje en este momento. Inténtalo más tarde."
        )
