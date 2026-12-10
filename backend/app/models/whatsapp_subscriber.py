"""A WhatsApp number subscribed to the Sospana Sonke daily opportunities digest.

People opt in by messaging the WhatsApp bot (SUBSCRIBE) and opt out with STOP.
The daily digest job (app.scheduler.jobs.send_whatsapp_digest) messages every
row with active=True each morning. The phone is the WhatsApp ``wa_id`` Meta
sends on inbound messages (digits, country code, no plus).
"""
from sqlalchemy import Boolean, String
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, TimestampMixin, UUIDMixin


class WhatsAppSubscriber(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "whatsapp_subscribers"

    phone: Mapped[str] = mapped_column(String(32), unique=True, index=True, nullable=False)
    active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
