"""Application configuration, loaded from environment variables.

All secrets and environment-specific values live here so that nothing sensitive
is hard-coded in the codebase (Security Architecture, blueprint section 15).
"""
from functools import lru_cache
from pydantic import AliasChoices, Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    # Core
    APP_NAME: str = "Sospana Sonke"
    ENV: str = "development"
    API_V1_PREFIX: str = "/api/v1"
    # Public base URL of THIS API, used to build clickable email links
    # (e.g. the account-verification link). Set to the deployed API URL in prod.
    PUBLIC_API_URL: str = "http://localhost:8000"
    # The public website. IndexNow pings this host. The key is empty unless set,
    # so a normal boot does not call IndexNow.
    PUBLIC_SITE_URL: str = "https://sospana-sonke.vercel.app"
    INDEXNOW_KEY: str = "a7c3e91b4d2f8065a1b9c0d4e6f81234"
    # Comma-separated list of allowed browser origins (the frontend URL in production).
    CORS_ORIGINS: str = "http://localhost:3000"

    # First-boot bootstrap (used by managed hosting). All optional and idempotent.
    AUTO_SEED: bool = False              # import the bundled company CSV if the table is empty
    ADMIN_EMAIL: str | None = None       # create this admin on first boot if it doesn't exist
    ADMIN_PASSWORD: str | None = None

    # Database. Defaults to a local SQLite file so the app runs with zero setup;
    # production uses the Postgres URL supplied via docker-compose / environment.
    DATABASE_URL: str = "sqlite:///./sospana.db"

    # Security
    # How many reverse proxies sit in front of this app and append to
    # X-Forwarded-For (Render: 1). 0 = trust nothing, use the socket address.
    TRUSTED_PROXY_HOPS: int = 1
    # Shared secret for server-only bulk id routes (/employers/ids, /jobs/ids).
    # Sent by the Next.js sitemap as X-Internal-Key. Never expose it to the browser.
    # Empty: allowed in development/test, refused (404) in production.
    SITEMAP_API_KEY: str = ""
    # Per-account brute-force lockout (complements the per-IP rate limit, which
    # a credential-stuffing botnet spreads across thousands of IPs).
    LOGIN_MAX_FAILURES: int = 10
    LOGIN_LOCKOUT_MINUTES: int = 15
    SECRET_KEY: str = "CHANGE-ME-IN-PRODUCTION-use-a-long-random-string"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30
    REFRESH_TOKEN_EXPIRE_DAYS: int = 14
    EMAIL_VERIFICATION_EXPIRE_HOURS: int = 48
    PASSWORD_RESET_EXPIRE_HOURS: int = 2
    MFA_ISSUER: str = "Sospana Sonke"

    # Google Sign-In (Google Identity Services). Set to the OAuth 2.0 Web client ID.
    # When unset, the /auth/google endpoint and the frontend button are disabled.
    GOOGLE_CLIENT_ID: str | None = None

    # Scraper health alerting
    SOURCE_FAILURE_ALERT_THRESHOLD: int = 3   # consecutive failures before an admin alert

    # Cron trigger: shared secret that lets an external scheduler (GitHub Actions,
    # cron-job.org, …) run a scheduler job without an admin login. Leave unset to
    # disable the endpoint entirely.
    CRON_SECRET: str | None = None

    # WhatsApp Cloud API bot (Meta). All optional: unset means the bot verifies
    # and parses but skips sending. See app/api/routes_whatsapp.py.
    WHATSAPP_VERIFY_TOKEN: str | None = None
    WHATSAPP_TOKEN: str | None = None
    WHATSAPP_PHONE_NUMBER_ID: str | None = None
    WHATSAPP_GRAPH_VERSION: str = "v21.0"

    # JavaScript-rendered careers pages (Phase 2). Uses headless Chromium — heavier,
    # so OFF by default (enable on infrastructure with enough memory).
    JS_RENDER_ENABLED: bool = False

    # URL tester
    URL_TEST_TIMEOUT_SECONDS: float = 10.0
    URL_TEST_USER_AGENT: str = "SospanaSonkeBot/0.1 (+https://sospanasonke.co.za/bot)"

    # File storage (CV uploads and generated documents).
    # Default is local disk for development; production uses S3-compatible storage.
    # auto = "db" in production (Render's disk is wiped on every restart), "local" elsewhere.
    STORAGE_BACKEND: str = "auto"           # auto | local | db | s3
    STORAGE_DIR: str = "./storage"          # used when STORAGE_BACKEND=local
    S3_BUCKET: str | None = None
    S3_ENDPOINT_URL: str | None = None
    S3_REGION: str | None = None

    # Upload limits and allowed CV types (blueprint sections 4 & 15).
    MAX_UPLOAD_MB: int = 8
    ALLOWED_CV_EXTENSIONS: tuple[str, ...] = ("pdf", "docx", "txt")

    # Malware scanning. When enabled, uploads are scanned with ClamAV (clamd).
    # When disabled, a safe fallback runs (size + type/magic-byte checks only).
    CLAMAV_ENABLED: bool = False
    CLAMAV_HOST: str = "localhost"
    CLAMAV_PORT: int = 3310

    # AI provider abstraction (blueprint section 24).
    AI_PROVIDER: str = "heuristic"          # heuristic | claude | openai
    AI_MODEL: str = "claude-haiku"          # provider-specific model id
    ANTHROPIC_API_KEY: str | None = None
    OPENAI_API_KEY: str | None = None

    # Subscription & payments (blueprint sections 17 & 26).
    PAYMENT_PROVIDER: str = "mock"          # mock | paystack
    PAYSTACK_SECRET_KEY: str | None = None
    PAYSTACK_PUBLIC_KEY: str | None = None
    # Public site, used for employer claim links. Employer checkout stays in
    # Paystack test mode until an administrator sets prices and test keys.
    FRONTEND_URL: str = "https://sospana-sonke.vercel.app"
    EMPLOYER_CHECKOUT_RETURN_URL: str = "https://sospana-sonke.vercel.app/organisation?checkout=return"
    PAYMENT_CALLBACK_URL: str = "http://localhost:3000/subscription/return"
    # Donations (one-off, voluntary "keep the app free" support) reuse the
    # same Paystack account but return the browser to a different page.
    # In prod set this to https://sospana-sonke.vercel.app/donate/thanks
    DONATION_RETURN_URL: str = "http://localhost:3000/donate/thanks"
    # Cell number donors cash-send to (FNB eWallet, ABSA CashSend, and the rest).
    # Empty means the donate page says cash send is not published yet.
    DONATION_CASHSEND_NUMBER: str | None = None
    # POPIA Information Officer. Defaults match the notice already published
    # on the privacy page; override in the environment if the officer changes.
    INFORMATION_OFFICER_NAME: str = "Lungani Tshabalala"
    INFORMATION_OFFICER_EMAIL: str = "gastricl@gmail.com"
    PLAN_AMOUNT_ZAR: int = 100              # the R100/month price
    PLAN_CURRENCY: str = "ZAR"
    BILLING_PERIOD_DAYS: int = 30
    TRIAL_DAYS: int = 14                     # free trial on sign-up; 0 disables
    PAST_DUE_GRACE_DAYS: int = 3             # access retained briefly after a failed renewal

    # Notifications & email (blueprint section 31).
    EMAIL_PROVIDER: str = "console"          # console | smtp. Ignored when BREVO_API_KEY is set.
    EMAIL_FROM: str = "Sospana Sonke <no-reply@sospanasonke.co.za>"
    NOTIFY_EMAILS: bool = False              # send emails in addition to dashboard notifications
    # Daily digest ("Your daily updates"): the ONLY email that carries opportunities.
    # POST /api/v1/cron/run/send_daily_digest at 06:00 UTC (08:00 SAST).
    DIGEST_DAILY_SEND_CAP: int = 250         # all email in a rolling 24h; Brevo free plan is 300/day
    DIGEST_DRY_RUN: bool = False             # true: report what WOULD be sent, send and record nothing
    DIGEST_MAX_ITEMS: int = 25               # items listed per email; the rest is "see more"
    DIGEST_LOOKBACK_HOURS: int = 24
    NOTIFY_SMS: bool = False
    NOTIFY_PUSH: bool = False
    SMS_PROVIDER: str = "console"            # console | twilio
    PUSH_PROVIDER: str = "console"           # console | fcm
    TWILIO_ACCOUNT_SID: str | None = None
    TWILIO_AUTH_TOKEN: str | None = None
    TWILIO_FROM: str | None = None
    SMTP_HOST: str | None = "smtp.gmail.com"   # Gmail SMTP; only used when EMAIL_PROVIDER=smtp
    SMTP_PORT: int = 587
    # Also read from "SMPT_USER": the production Render service was set up with
    # that typo, which left SMTP_USER empty and silently stopped ALL email
    # (verification, password reset, login alerts). Accepting both spellings
    # fixes it without anyone re-entering settings; SMTP_USER wins if both exist.
    SMTP_USER: str | None = Field(default=None, validation_alias=AliasChoices("SMTP_USER", "SMPT_USER"))
    SMTP_PASSWORD: str | None = None
    # Legacy owner email on every successful sign-in. OFF by default now: when a client
    # signs in, admins get an in-app notice (type client_login) instead, and each admin
    # can switch on an optional email digest from the Admin page (off by default).
    # Set LOGIN_ALERTS_ENABLED=true to keep one email per sign-in. Recipient(s):
    # LOGIN_ALERT_EMAIL (comma-separated), falling back to SMTP_USER, then ADMIN_EMAIL.
    # Delivers when BREVO_API_KEY is set, or when EMAIL_PROVIDER=smtp. Independent of NOTIFY_EMAILS.
    LOGIN_ALERTS_ENABLED: bool = False
    LOGIN_ALERT_EMAIL: str | None = None
    # Brevo transactional HTTPS (free plan, 300 emails/day). Render free cannot open SMTP.
    # When the key is set, every email path uses POST https://api.brevo.com/v3/smtp/email
    # and the SMTP settings below are left unused. Unset = existing console/SMTP behaviour.
    BREVO_API_KEY: str | None = None
    BREVO_SENDER_EMAIL: str | None = None
    BREVO_SENDER_NAME: str = "Sospana Sonke"

    # Application automation (blueprint sections 13, 14, 28 — Phase 2).
    # OFF by default: a global kill-switch so automated submission is opt-in and safe.
    AUTOMATION_ENABLED: bool = False
    PLAYWRIGHT_EXECUTABLE_PATH: str | None = None   # set to the installed Chromium in prod
    PLAYWRIGHT_TIMEOUT_MS: int = 20000
    PLAYWRIGHT_USER_AGENT: str = "SospanaSonkeBot/0.1 (+https://sospanasonke.co.za/bot)"

    # Observability. Logging itself (app/core/logging.py) always runs; Sentry error
    # tracking is opt-in — leave unset and it's a no-op, set it to a real Sentry DSN
    # to get exception alerting in production.
    SENTRY_DSN: str | None = None


# The SECRET_KEY above must never be used in production: it is a well-known
# placeholder, publicly visible in this file, so any deployment left on it would
# have forgeable JWTs. Render sets SECRET_KEY via `generateValue: true`, but this
# fail-safe protects any other deployment target too.
_INSECURE_DEFAULT_SECRET_KEY = "CHANGE-ME-IN-PRODUCTION-use-a-long-random-string"


@lru_cache
def get_settings() -> "Settings":
    s = Settings()
    if s.ENV == "production" and s.SECRET_KEY == _INSECURE_DEFAULT_SECRET_KEY:
        raise RuntimeError(
            "Refusing to start: ENV=production but SECRET_KEY is still the insecure "
            "placeholder value. Set a strong, random SECRET_KEY environment variable."
        )
    return s


settings = get_settings()
