# Sospana Sonke WhatsApp Bot — Setup Guide

The bot code is already in the backend. It won't send or receive anything until
you connect it to a WhatsApp number on Meta's **WhatsApp Cloud API** and add four
environment variables on Render. Everything below is on *your* side — it needs
your Meta login, so I can't do it for you, but it's about 20 minutes.

The bot is safe to deploy before this is done: with no token it just verifies and
parses messages and skips sending (no errors).

---

## What the bot does

When someone messages your WhatsApp Business number, it replies with a menu:

1. Today's fresh opportunities
2. Search by province (e.g. `2 Gauteng`)
3. Search by type (e.g. `3 learnership`)
4. Subscribe to a daily digest (reply `STOP` to leave)
5. Open the website

They can also just type what they want — `nursing learnership`, `Eskom`,
`bursary`, `Durban` — and it searches. Every result is a real, open, publicly
listed role pulled from the same data the website shows (it never invents a job).
Subscribers get a short digest each morning (it rides on the existing daily job).

---

## Step 1 — Create a Meta app (once)

1. Go to **developers.facebook.com** -> *My Apps* -> *Create App*.
2. Use case: **Other** -> type: **Business**.
3. Link it to your **Sospana Sonke** Business Portfolio.
4. On the app dashboard, find **WhatsApp** and click *Set up*.

## Step 2 — Get your test number working

Under **WhatsApp -> API Setup** you'll see:

- A **test phone number** Meta gives you (free, for trying it out).
- A **Phone number ID** -> this is your `WHATSAPP_PHONE_NUMBER_ID`.
- A **temporary access token** (valid ~24 h) -> good for a first test only.
- A box to add **recipient numbers** — add your own number so you can message the
  bot while testing.

Send yourself the sample message to confirm the number is live.

## Step 3 — Add the four environment variables on Render

In the Render dashboard, open your **backend** service -> *Environment* -> add:

| Key | Value |
|-----|-------|
| `WHATSAPP_VERIFY_TOKEN` | Any secret string you make up (e.g. `sospana-verify-7f3k`). You'll paste the *same* string into Meta in Step 4. |
| `WHATSAPP_TOKEN` | The access token from Meta (temporary for now; permanent in Step 6). |
| `WHATSAPP_PHONE_NUMBER_ID` | The Phone number ID from Step 2. |
| `WHATSAPP_GRAPH_VERSION` | `v21.0` (optional — this is the default). |

Save — Render redeploys automatically.

## Step 4 — Point Meta's webhook at the backend

1. In the Meta app: **WhatsApp -> Configuration -> Webhook -> Edit**.
2. **Callback URL:**
   `https://<your-render-backend-domain>/api/v1/whatsapp/webhook`
   (use your real Render backend URL — the FastAPI service, not the Vercel site).
3. **Verify token:** the exact string you put in `WHATSAPP_VERIFY_TOKEN`.
4. Click **Verify and save** — Meta calls the webhook and it should go green.
5. Under **Webhook fields**, click *Manage* and **subscribe to `messages`**.

## Step 5 — Test it

From the number you added as a recipient, WhatsApp the test number: send `hi`.
You should get the menu back. Try `1`, `learnership`, `Gauteng`, `subscribe`.

## Step 6 — Go live (when you're ready)

The test number and temporary token are only for trying it out. For the public:

1. **Add a real phone number**: WhatsApp -> API Setup -> *Add phone number*. Use a
   number **not** already on the normal WhatsApp/WhatsApp Business app. Verify it.
   (A new SIM or a spare number works well.)
2. **Create a permanent token**: Business Settings -> *Users -> System users* ->
   add a system user -> *Generate token* -> select your app -> permissions
   `whatsapp_business_messaging` and `whatsapp_business_management`. Copy it into
   `WHATSAPP_TOKEN` on Render (this token doesn't expire).
3. **Business verification**: to message people who haven't messaged you first,
   and to lift limits, Meta asks you to verify your business. Follow the prompts
   in *Business Settings -> Security Centre*.

> Note on how WhatsApp works: a user must message the bot first (or tap a click-to-chat
> link). The bot can then reply freely for 24 hours. The daily digest to subscribers
> after that 24-hour window needs an approved **message template** — tell me when
> you're at that point and I'll add template support.

---

## Promote the bot

Once live, share a click-to-chat link so people can start the bot in one tap:

`https://wa.me/<your-number-in-full-international-format>?text=hi`

(e.g. `https://wa.me/27XXXXXXXXX?text=hi`). This can go on the website, the Facebook
group, and your WhatsApp channel.
