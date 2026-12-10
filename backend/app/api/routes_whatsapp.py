"""WhatsApp Cloud API bot for Sospana Sonke.

Meta's WhatsApp Cloud API talks to this backend over one webhook:
  GET  /api/v1/whatsapp/webhook  - Meta's one-time verification (echoes hub.challenge)
  POST /api/v1/whatsapp/webhook  - inbound user messages; we reply via the Graph API

The bot is menu-driven and reuses the same public job data the website shows, so
it never invents a vacancy and only ever lists open, publicly visible roles.

Environment (set these in Render; see app.core.config.Settings):
  WHATSAPP_VERIFY_TOKEN     any secret string you also type into Meta's webhook config
  WHATSAPP_TOKEN            the WhatsApp access token (a System User token in production)
  WHATSAPP_PHONE_NUMBER_ID  the Phone Number ID from WhatsApp > API Setup
  WHATSAPP_GRAPH_VERSION    optional, defaults to v21.0

When the token/phone id are unset the bot still verifies and parses messages but
simply skips sending (logged), so deploying before Meta is wired up is harmless.
"""
from __future__ import annotations

import logging

import httpx
from fastapi import APIRouter, Request, Response, status
from sqlalchemy import or_

from app.api.routes_vacancies import _apply_link, _open_public
from app.core.config import settings
from app.db.session import SessionLocal
from app.models.company import Company
from app.models.vacancy import Vacancy
from app.models.whatsapp_subscriber import WhatsAppSubscriber

logger = logging.getLogger(__name__)
router = APIRouter(tags=["whatsapp"])

_GRAPH = "https://graph.facebook.com"

# Words in a free-text message that we read as an opportunity-type filter.
_TYPE_WORDS = {
    "learnership": "learnership", "learnerships": "learnership",
    "bursary": "bursary", "bursaries": "bursary",
    "internship": "internship", "internships": "internship", "intern": "internship",
    "graduate": "graduate_programme", "graduates": "graduate_programme", "grad": "graduate_programme",
}

_GREETINGS = {"hi", "hello", "hey", "hie", "start", "menu", "help", "0",
              "molo", "sawubona", "dumela", "hallo", "yebo"}

_SITE = (getattr(settings, "PUBLIC_SITE_URL", None) or "https://sospana-sonke.vercel.app").rstrip("/")

MENU = (
    "\U0001F44B *Sospana Sonke — SA Jobs, Learnerships & Bursaries*\n"
    "Free opportunities from every province. Reply with a number:\n\n"
    "1️⃣  Today's fresh opportunities\n"
    "2️⃣  Search by *province* (e.g. 2 Gauteng)\n"
    "3️⃣  Search by *type* (e.g. 3 learnership)\n"
    "4️⃣  Subscribe to the daily digest\n"
    "5️⃣  Open the website\n\n"
    "Or just type what you're looking for — e.g. _nursing learnership_ or _Eskom_.\n"
    "Reply *STOP* to leave the daily digest."
)


# --- Graph send -------------------------------------------------------------
def send_text(to: str, body: str) -> None:
    """Send a plain-text WhatsApp message. No-op (logged) when unconfigured."""
    token = getattr(settings, "WHATSAPP_TOKEN", None)
    phone_number_id = getattr(settings, "WHATSAPP_PHONE_NUMBER_ID", None)
    if not token or not phone_number_id:
        logger.warning("WhatsApp not configured (token/phone id missing); skipping send to %s", to)
        return
    version = getattr(settings, "WHATSAPP_GRAPH_VERSION", None) or "v21.0"
    url = f"{_GRAPH}/{version}/{phone_number_id}/messages"
    payload = {
        "messaging_product": "whatsapp",
        "recipient_type": "individual",
        "to": to,
        "type": "text",
        "text": {"preview_url": True, "body": body[:4096]},
    }
    try:
        resp = httpx.post(
            url, json=payload,
            headers={"Authorization": f"Bearer {token}"},
            timeout=15,
        )
        if resp.status_code >= 400:
            logger.warning("WhatsApp send failed %s: %s", resp.status_code, resp.text[:500])
    except Exception:  # pragma: no cover - network best effort
        logger.warning("WhatsApp send raised", exc_info=True)


# --- Data (reuses the website's public job helpers) -------------------------
def _search(db, q: str | None, limit: int = 8):
    """Open, publicly visible roles, newest first. q matches title/employer/location,
    and a type word (learnership/bursary/internship/graduate) narrows by type."""
    query = db.query(Vacancy, Company).join(Company, Company.id == Vacancy.company_id)
    query = _open_public(query)
    if q:
        term = q.strip()[:60]
        words = [w for w in term.lower().split() if w]
        otype = next((_TYPE_WORDS[w] for w in words if w in _TYPE_WORDS), None)
        like = f"%{term}%"
        conds = [
            Vacancy.title.ilike(like),
            Company.company_name.ilike(like),
            Vacancy.location.ilike(like),
        ]
        if otype:
            # A bare type word ("learnership") should list that type, not text-match it.
            if len(words) == 1:
                conds = [Vacancy.opportunity_type == otype]
            else:
                conds.append(Vacancy.opportunity_type == otype)
        query = query.filter(or_(*conds))
    return query.order_by(Vacancy.last_seen_at.desc()).limit(limit).all()


def _format(rows, title: str, empty: str) -> str:
    if not rows:
        return empty
    lines = [f"*{title}*", ""]
    for vacancy, company in rows:
        loc = vacancy.location or company.country or ""
        closes = f" · closes {vacancy.closing_date.isoformat()}" if vacancy.closing_date else ""
        url = _apply_link(vacancy) or _SITE
        lines.append(f"• *{vacancy.title}* — {company.company_name}")
        meta = " ".join(x for x in [f"\U0001F4CD {loc}" if loc else "", closes.strip(" ·")] if x)
        if meta:
            lines.append(f"  {meta}")
        lines.append(f"  \U0001F449 {url}")
        lines.append("")
    lines.append(f"More & filters: {_SITE}")
    lines.append("Reply *MENU* for options.")
    return "\n".join(lines)


# --- Subscribers ------------------------------------------------------------
def _subscribe(db, phone: str) -> None:
    row = db.query(WhatsAppSubscriber).filter(WhatsAppSubscriber.phone == phone).one_or_none()
    if row is None:
        db.add(WhatsAppSubscriber(phone=phone, active=True))
    elif not row.active:
        row.active = True
    db.commit()


def _unsubscribe(db, phone: str) -> None:
    row = db.query(WhatsAppSubscriber).filter(WhatsAppSubscriber.phone == phone).one_or_none()
    if row is not None and row.active:
        row.active = False
        db.commit()


# --- Routing ----------------------------------------------------------------
def _route(db, phone: str, text: str) -> str:
    t = (text or "").strip()
    low = t.lower()

    if not low or low in _GREETINGS:
        return MENU
    if low in {"stop", "unsubscribe", "cancel", "out"}:
        _unsubscribe(db, phone)
        return "You've left the daily digest. Reply *SUBSCRIBE* to turn it back on anytime. \U0001F44B"
    if low in {"4", "subscribe", "sub", "daily", "in"}:
        _subscribe(db, phone)
        return ("✅ Subscribed! Each morning you'll get a short list of fresh opportunities.\n"
                "Reply *STOP* anytime to leave.")
    if low in {"5", "website", "site", "web", "link"}:
        return f"\U0001F310 Browse everything free, no sign-up needed:\n{_SITE}"
    if low in {"1", "today", "jobs", "opportunities", "new", "latest"}:
        return _format(_search(db, None), title="\U0001F195 Fresh opportunities",
                       empty="Nothing new is listed right now — check back soon, or reply *MENU*.")

    # 2 / 3 prefixes, or free text -> search.
    query = t
    for prefix in ("province", "search", "find", "jobs in", "job in", "sector", "type", "2", "3"):
        if low.startswith(prefix):
            query = t[len(prefix):].strip(" :-") or ""
            break
    if not query:
        return ("Tell me what to search for — a province (e.g. *Gauteng*), a type "
                "(*learnership*, *bursary*, *internship*), or an employer. Reply *MENU* for options.")
    return _format(
        _search(db, query),
        title=f"\U0001F50E Results for “{query}”",
        empty=(f"No open matches for “{query}” right now. Try a province (e.g. Gauteng) or a type "
               f"(learnership, bursary, internship), or reply *MENU*."),
    )


def _handle(phone: str, text: str) -> None:
    db = SessionLocal()
    try:
        reply = _route(db, phone, text)
        if reply:
            send_text(phone, reply)
    except Exception:  # pragma: no cover - never let a bad message break the webhook
        logger.warning("WhatsApp message handling failed", exc_info=True)
    finally:
        db.close()


# --- Webhook ----------------------------------------------------------------
@router.get("/whatsapp/webhook")
def verify(request: Request) -> Response:
    """Meta's webhook verification handshake."""
    params = request.query_params
    mode = params.get("hub.mode")
    token = params.get("hub.verify_token")
    challenge = params.get("hub.challenge")
    expected = getattr(settings, "WHATSAPP_VERIFY_TOKEN", None)
    if mode == "subscribe" and expected and token == expected:
        return Response(content=challenge or "", media_type="text/plain")
    return Response(status_code=status.HTTP_403_FORBIDDEN)


@router.post("/whatsapp/webhook")
async def inbound(request: Request) -> dict:
    """Receive inbound messages. Always answers 200 quickly so Meta does not retry."""
    try:
        data = await request.json()
    except Exception:
        return {"status": "ignored"}

    try:
        for entry in data.get("entry", []) or []:
            for change in entry.get("changes", []) or []:
                value = change.get("value", {}) or {}
                for msg in value.get("messages", []) or []:
                    frm = msg.get("from")
                    if not frm:
                        continue
                    msg_type = msg.get("type")
                    text = ""
                    if msg_type == "text":
                        text = (msg.get("text") or {}).get("body", "")
                    elif msg_type == "interactive":
                        inter = msg.get("interactive") or {}
                        reply = inter.get("button_reply") or inter.get("list_reply") or {}
                        text = reply.get("title") or reply.get("id") or ""
                    elif msg_type == "button":
                        text = (msg.get("button") or {}).get("text", "")
                    _handle(frm, text)
    except Exception:  # pragma: no cover
        logger.warning("WhatsApp inbound parsing failed", exc_info=True)
    return {"status": "ok"}
