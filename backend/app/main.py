"""Sospana Sonke API entrypoint."""
import logging
import os
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Response
from sqlalchemy.orm import Session
from fastapi.middleware.cors import CORSMiddleware
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.middleware import SlowAPIMiddleware

from starlette.middleware.gzip import GZipMiddleware

from app.core.config import settings
from app.core.bulk_access_log import bulk_line, is_bulk
from app.core.logging import configure_logging, install_uvicorn_scrubbers
from app.core.request_id import RequestTimer, access_line, access_log, request_id_from
from app.core.memory import limit_malloc_arenas
from app.core.origins import VERCEL_ORIGIN_REGEX
from app.core.rate_limit import limiter
from app.db.session import describe_database, get_db, init_db
from app.api import (
    routes_auth, routes_companies, routes_profile, routes_cv, routes_vacancies, routes_matches,
    routes_documents, routes_applications, routes_subscription, routes_donation, routes_dashboard,
    routes_notifications, routes_cron, routes_tailor, routes_watches, routes_career, routes_messages, routes_account, routes_comments, routes_spark, routes_ads,
    routes_intelligence, routes_employers, routes_alerts, routes_labour, routes_organisations,
    routes_cv_audit, routes_game, routes_whatsapp,
)

# Set up logging (and Sentry, if SENTRY_DSN is configured) before anything else
# runs, so startup itself — and every request/job after it — is observable.
configure_logging()
logger = logging.getLogger(__name__)
bulk_access_log = logging.getLogger("app.bulk_access")
# Before uvicorn starts any threadpool thread: cap glibc malloc arenas so
# memory freed after a burst is reused instead of parked per thread.
limit_malloc_arenas()


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Again here, in case the server configured its loggers after import.
    install_uvicorn_scrubbers()
    try:
        init_db()
    except Exception:
        # The database can be unreachable (for example a provider quota block).
        # Boot anyway: /health answers, and /jobs serves its saved snapshot
        # until the database is back. A real schema problem still shows in the
        # logs and on every database request.
        logger.exception("init_db failed; starting in degraded mode without the database")
    # First-boot bootstrap (seed companies + create admin) when configured.
    try:
        from app.db.session import SessionLocal
        from app.services.bootstrap import bootstrap
        db = SessionLocal()
        try:
            bootstrap(db)
        finally:
            db.close()
    except Exception:
        logger.exception("Optional startup bootstrap failed; continuing without it")
    yield


def create_app() -> FastAPI:
    # In production, hide the interactive API docs and raw OpenAPI schema: they
    # map out every endpoint, request/response shape and internal route name for
    # anyone who finds the URL. Still fully available in dev/staging for testing.
    is_production = settings.ENV == "production"
    app = FastAPI(
        title=f"{settings.APP_NAME} API",
        version="0.1.0",
        description="AI-powered job discovery, CV tailoring and application platform (Phase 1 foundation).",
        lifespan=lifespan,
        docs_url=None if is_production else "/docs",
        redoc_url=None if is_production else "/redoc",
        openapi_url=None if is_production else "/openapi.json",
    )

    # Rate limiting (brute-force / abuse protection on sensitive endpoints -- see
    # app/core/rate_limit.py and the @limiter.limit(...) decorators in routes_auth.py).
    app.state.limiter = limiter
    app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)
    app.add_middleware(SlowAPIMiddleware)

    # CORS: allowed browser origins come from config (set the frontend URL in prod).
    # Trailing slashes/whitespace are stripped so a stray "/" can't break matching.
    origins = [o.strip().rstrip("/") for o in settings.CORS_ORIGINS.split(",") if o.strip()]
    app.add_middleware(
        CORSMiddleware,
        allow_origins=origins,
        # Production alias plus this team's Vercel previews. End-anchored on
        # purpose: Starlette matches with re.match, which does not require the
        # pattern to consume the whole origin. See app/core/origins.py.
        allow_origin_regex=VERCEL_ORIGIN_REGEX,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "X-Privacy-Opt-Out"],
        max_age=600,
    )

    # Generous global cap on declared request size, ahead of everything else. The
    # upload endpoints (CV upload, company CSV import) already abort mid-read past
    # their own limit rather than buffering the whole body first -- but that only
    # covers those two routes. Any endpoint accepting a body (a large JSON payload,
    # say) had no size limit at all otherwise. This only catches requests with an
    # honest Content-Length header (chunked-encoding without one slips past it),
    # so it's defense-in-depth alongside the per-upload caps, not a replacement.
    _MAX_REQUEST_BYTES = 30 * 1024 * 1024  # 30MB: above the largest allowed upload (CV + margin)

    @app.middleware("http")
    async def limit_request_size(request, call_next):
        content_length = request.headers.get("content-length")
        if content_length is not None:
            try:
                if int(content_length) > _MAX_REQUEST_BYTES:
                    from fastapi.responses import PlainTextResponse
                    return PlainTextResponse("Request body too large.", status_code=413)
            except ValueError:
                pass
        return await call_next(request)

    @app.middleware("http")
    async def log_unhandled_exceptions(request, call_next):
        # Outermost middleware (registered after add_security_headers, so it
        # wraps it): catches anything that reaches here unhandled from a route,
        # dependency, or another middleware, logs it with request context, then
        # re-raises so FastAPI/Starlette's normal 500 handling is unchanged.
        # Without this, an error outside the job runner or the routes with their
        # own try/except left literally no trace anywhere.
        try:
            return await call_next(request)
        except Exception:
            logging.getLogger("app.request").exception(
                "Unhandled exception on %s %s", request.method, request.url.path)
            raise

    @app.middleware("http")
    async def assign_request_id(request, call_next):
        # The id is on the response, and one JSON line records method, path,
        # status and duration. The query string is not logged.
        request_id = request_id_from(request.headers.get("x-request-id"))
        request.state.request_id = request_id
        timer = RequestTimer()
        status_code = 500
        try:
            response = await call_next(request)
            status_code = response.status_code
            response.headers["X-Request-ID"] = request_id
            return response
        finally:
            access_log.info(access_line(
                request_id, request.method, request.url.path, status_code, timer.elapsed_ms(),
            ))
            if request.method == "GET" and is_bulk(request.url.path):
                try:
                    bulk_access_log.info(bulk_line(request, status_code))
                except Exception:
                    pass

    @app.middleware("http")
    async def add_security_headers(request, call_next):
        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=(), payment=()"
        # Harmless on plain HTTP (browsers only honour HSTS on https responses);
        # Render terminates TLS in front of this app, so this covers the real traffic.
        response.headers["Strict-Transport-Security"] = "max-age=63072000; includeSubDomains"
        # This API only ever serves JSON, never HTML/JS meant to run in a browser
        # (docs UI aside, and that's disabled in production), so a locked-down CSP
        # is free security with no functionality cost. Skip it on the docs routes
        # in non-production so Swagger/Redoc's own scripts still load for testing.
        if request.url.path not in ("/docs", "/redoc", "/openapi.json"):
            response.headers["Content-Security-Policy"] = "default-src 'none'; frame-ancestors 'none'"
        return response

    # A stored file that no longer exists (e.g. uploaded before storage moved
    # into the database, when Render's disk was wiped on every restart) used to
    # surface as a bare 500. Tell the person what happened and what to do.
    @app.exception_handler(FileNotFoundError)
    async def missing_file(request, exc):
        from fastapi.responses import JSONResponse
        return JSONResponse(status_code=410, content={
            "detail": "This file is no longer available: it was lost in a server restart before "
                      "storage was made permanent. Please re-upload your CV or generate the document again."})

    # Database unreachable (e.g. a provider quota block): sign-in and sign-up must
    # answer with a clear 503 and a friendly message, never a bare 500.
    from sqlalchemy.exc import DBAPIError, OperationalError as _SAOperationalError

    AUTH_PAUSED_MESSAGE = ("Sign-in is paused during maintenance. You can still browse "
                           "today's jobs, no account needed.")

    async def _db_unavailable(request, exc):
        from fastapi.responses import JSONResponse
        if request.url.path.startswith(f"{settings.API_V1_PREFIX}/auth"):
            return JSONResponse(status_code=503, headers={"Retry-After": "3600"},
                                content={"detail": AUTH_PAUSED_MESSAGE, "code": "maintenance"})
        return JSONResponse(status_code=503, headers={"Retry-After": "3600"},
                            content={"detail": "The service is under maintenance. Please try again later.",
                                     "code": "maintenance"})

    app.add_exception_handler(_SAOperationalError, _db_unavailable)
    app.add_exception_handler(DBAPIError, _db_unavailable)

    @app.get("/api/v1/status", tags=["system"])
    def service_status(response: Response, db: Session = Depends(get_db)) -> dict:
        """Database ping and scanner freshness. /health stays free of that I/O."""
        from app.services.status_report import status_report
        response.headers["Cache-Control"] = "public, max-age=30, s-maxage=600, stale-while-revalidate=600"
        try:
            return status_report(db)
        except Exception:
            # A database block must not turn the status page into a 500.
            from datetime import datetime, timezone
            try:
                db.rollback()
            except Exception:
                pass
            return {
                "status": "down",
                "checked_at": datetime.now(timezone.utc).isoformat(),
                "components": {"api": {"status": "ok"}, "database": {"status": "down"},
                               "scanner": {"status": "unknown"}},
            }

    @app.get("/health", tags=["system"])
    async def health(response: Response) -> dict:
        # no-store: a redeploy must show the new RENDER_GIT_COMMIT immediately.
        # db_pooled / db_region come from the hostname only (no credentials).
        # async + no I/O: answered on the event loop, so it never waits for a
        # threadpool thread or a DB connection while other routes are busy.
        response.headers["Cache-Control"] = "no-store"
        db = describe_database()
        return {
            "status": "ok",
            "app": settings.APP_NAME,
            "env": settings.ENV,
            "commit": os.environ.get("RENDER_GIT_COMMIT") or None,
            "db_pooled": db["pooled"],
            "db_region": db["region"],
        }

    app.include_router(routes_auth.router, prefix=settings.API_V1_PREFIX)
    app.include_router(routes_companies.router, prefix=settings.API_V1_PREFIX)
    app.include_router(routes_profile.router, prefix=settings.API_V1_PREFIX)
    app.include_router(routes_cv.router, prefix=settings.API_V1_PREFIX)
    app.include_router(routes_vacancies.router, prefix=settings.API_V1_PREFIX)
    app.include_router(routes_intelligence.router, prefix=settings.API_V1_PREFIX)
    app.include_router(routes_labour.router, prefix=settings.API_V1_PREFIX)
    app.include_router(routes_employers.router, prefix=settings.API_V1_PREFIX)
    app.include_router(routes_alerts.router, prefix=settings.API_V1_PREFIX)
    app.include_router(routes_matches.router, prefix=settings.API_V1_PREFIX)
    app.include_router(routes_documents.router, prefix=settings.API_V1_PREFIX)
    app.include_router(routes_applications.router, prefix=settings.API_V1_PREFIX)
    app.include_router(routes_subscription.router, prefix=settings.API_V1_PREFIX)
    app.include_router(routes_donation.router, prefix=settings.API_V1_PREFIX)
    app.include_router(routes_dashboard.router, prefix=settings.API_V1_PREFIX)
    app.include_router(routes_notifications.router, prefix=settings.API_V1_PREFIX)
    app.include_router(routes_cron.router, prefix=settings.API_V1_PREFIX)
    app.include_router(routes_tailor.router, prefix=settings.API_V1_PREFIX)
    app.include_router(routes_watches.router, prefix=settings.API_V1_PREFIX)
    app.include_router(routes_career.router, prefix=settings.API_V1_PREFIX)
    app.include_router(routes_messages.router, prefix=settings.API_V1_PREFIX)
    app.include_router(routes_account.router, prefix=settings.API_V1_PREFIX)
    app.include_router(routes_spark.router, prefix=settings.API_V1_PREFIX)
    app.include_router(routes_comments.router, prefix=settings.API_V1_PREFIX)
    app.include_router(routes_ads.router, prefix=settings.API_V1_PREFIX)
    app.include_router(routes_organisations.router, prefix=settings.API_V1_PREFIX)
    app.include_router(routes_organisations.admin_router, prefix=settings.API_V1_PREFIX)
    app.include_router(routes_cv_audit.router, prefix=settings.API_V1_PREFIX)
    app.include_router(routes_game.router, prefix=settings.API_V1_PREFIX)
    app.include_router(routes_game.admin_router, prefix=settings.API_V1_PREFIX)
    app.include_router(routes_whatsapp.router, prefix=settings.API_V1_PREFIX)

    # Outermost user middleware (last add_middleware is wrapped latest). Compresses
    # JSON directory payloads. /health and other tiny bodies stay plain: the
    # default floor is 500 bytes, which the keep-warm ping wants uncompressed.
    app.add_middleware(GZipMiddleware, minimum_size=500)
    return app


app = create_app()
