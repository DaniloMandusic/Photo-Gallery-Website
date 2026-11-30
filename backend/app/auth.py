"""Single-owner, single-process authentication. No persistent session storage."""
import hashlib
import hmac
import json
import os
import re
import secrets
import threading
import time
from collections import deque
from dataclasses import dataclass
from urllib.parse import urlsplit

from fastapi import APIRouter, HTTPException, Request, Response
from starlette.concurrency import run_in_threadpool
from starlette.responses import JSONResponse

COOKIE = "gallery_owner"
ITERATIONS = 600_000
SESSION_SECONDS = 8 * 60 * 60
LOCAL_ORIGINS = frozenset(f"http://{host}:{port}" for host in ("localhost", "127.0.0.1") for port in (5173, 4173))


def password_hash(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, ITERATIONS)
    return f"pbkdf2-sha256${ITERATIONS}${salt.hex()}${digest.hex()}"


@dataclass(frozen=True)
class AuthConfig:
    password_hash: str = ""
    origins: frozenset[str] = frozenset()
    local_http: bool = False

    @classmethod
    def from_environment(cls):
        local = os.environ.get("GALLERY_AUTH_LOCAL_HTTP") == "1"
        origins = os.environ.get("GALLERY_AUTH_ORIGINS")
        return cls(os.environ.get("GALLERY_OWNER_PASSWORD_HASH", ""),
                   frozenset(x.strip() for x in origins.split(",")) if origins is not None else LOCAL_ORIGINS if local else frozenset(), local)

    def valid(self):
        if not re.fullmatch(r"pbkdf2-sha256\$600000\$[0-9a-f]{32}\$[0-9a-f]{64}", self.password_hash):
            return False
        if not self.origins:
            return False
        for origin in self.origins:
            try:
                url = urlsplit(origin)
                if (url.username or url.password or url.path or url.query or url.fragment or not url.hostname
                        or url.port == 0 or origin != f"{url.scheme}://{url.netloc}"):
                    return False
                if url.scheme != "https" and not (self.local_http and url.scheme == "http" and url.hostname in ("localhost", "127.0.0.1")):
                    return False
                if self.local_http and url.hostname not in ("localhost", "127.0.0.1"):
                    return False
            except ValueError:
                return False
        return True


class OwnerAuth:
    def __init__(self, config: AuthConfig, clock=time.monotonic):
        self.config = config
        self.clock = clock
        self.configured = config.valid()
        self.sessions: dict[str, float] = {}
        self.attempts: deque[float] = deque()
        self.lock = threading.Lock()

    def prune(self, now):
        self.sessions = {token: expiry for token, expiry in self.sessions.items() if expiry > now}
        while self.attempts and self.attempts[0] <= now - 60:
            self.attempts.popleft()

    def authenticated(self, request):
        with self.lock:
            self.prune(self.clock())
            return self.configured and request.cookies.get(COOKIE) in self.sessions

    def login(self, password, old_token):
        with self.lock:
            now = self.clock()
            self.prune(now)
            if len(self.attempts) >= 5:
                raise HTTPException(429, "Too many login attempts. Wait one minute and retry.", headers={"Retry-After": "60"})
            # Reserve before expensive verification; one bounded global bucket, no IP trust.
            self.attempts.append(now)
        _, _, salt, expected = self.config.password_hash.split("$")
        actual = hashlib.pbkdf2_hmac("sha256", password.encode(), bytes.fromhex(salt), ITERATIONS)
        if not hmac.compare_digest(actual, bytes.fromhex(expected)):
            raise HTTPException(401, "Incorrect password.")
        with self.lock:
            self.prune(self.clock())
            self.sessions.pop(old_token, None)
            if len(self.sessions) >= 32:
                del self.sessions[min(self.sessions, key=self.sessions.get)]
            token = secrets.token_urlsafe(32)
            self.sessions[token] = self.clock() + SESSION_SECONDS
            return token

    def cookie_options(self):
        return dict(path="/api/admin", httponly=True, secure=not self.config.local_http, samesite="strict")

    def router(self):
        router = APIRouter(prefix="/api/admin")

        @router.post("/login")
        async def login(request: Request, response: Response):
            body = bytearray()
            async for chunk in request.stream():
                if len(body) + len(chunk) > 4096:
                    raise HTTPException(413, "Login request too large.")
                body.extend(chunk)
            try:
                data = json.loads(body)
                password = data.get("password") if isinstance(data, dict) else None
                if not isinstance(password, str) or not 1 <= len(password) <= 1024 or set(data) != {"password"}:
                    raise ValueError()
                password.encode("utf-8")
            except (ValueError, UnicodeError, RecursionError):
                raise HTTPException(422, "Enter a password of 1–1024 characters.") from None
            token = await run_in_threadpool(self.login, password, request.cookies.get(COOKIE))
            response.set_cookie(COOKIE, token, **self.cookie_options())
            return {"authenticated": True, "expires_in": SESSION_SECONDS}

        @router.get("/session")
        def session(request: Request):
            if not self.authenticated(request):
                raise HTTPException(401, "Please log in again.")
            with self.lock:
                remaining = max(0, self.sessions.get(request.cookies.get(COOKIE), 0) - self.clock())
            return {"authenticated": True, "expires_in": remaining}

        @router.post("/logout")
        def logout(request: Request, response: Response):
            with self.lock:
                self.sessions.pop(request.cookies.get(COOKIE), None)
            response.delete_cookie(COOKIE, **self.cookie_options())
            return {"authenticated": False}

        return router


class AuthGuard:
    """Guard the entire admin namespace before body parsing or CMS storage work."""
    def __init__(self, app, auth):
        self.app, self.auth = app, auth

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or not scope["path"].startswith("/api/admin/"):
            return await self.app(scope, receive, send)
        request = Request(scope)
        error = None
        if not self.auth.configured:
            error = (503, "Owner access is not configured. Check backend authentication settings.")
        elif scope["method"] not in ("GET", "HEAD", "OPTIONS"):
            origins = request.headers.getlist("origin")
            if len(origins) != 1 or origins[0] not in self.auth.config.origins:
                error = (403, "Request origin is not allowed.")
        if error is None and scope["path"].rstrip("/") not in ("/api/admin/login", "/api/admin/logout") and not self.auth.authenticated(request):
            error = (401, "Please log in again.")

        async def no_store(message):
            if message["type"] == "http.response.start":
                message["headers"] = [(k, v) for k, v in message["headers"] if k.lower() != b"cache-control"] + [(b"cache-control", b"no-store")]
            await send(message)

        if error:
            return await JSONResponse({"detail": error[1]}, status_code=error[0])(scope, receive, no_store)
        await self.app(scope, receive, no_store)
