"""WSGI endpoint for one-time Sparechips contributions."""
import json
import logging
import os
import re
import threading
import time
from collections import deque
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

ORIGIN = "https://ihavesparechips.com"
SECRET = os.environ["STRIPE_CHIPS_SECRET"]
PUBLISHABLE = os.environ["STRIPE_CHIPS_PUBLISHABLE"]
ATTEMPT = re.compile(r"[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}")
lock = threading.Lock()
recent = deque()


def available(peer):
    now = time.monotonic()
    with lock:
        while recent and recent[0][0] <= now - 60:
            recent.popleft()
        if len(recent) >= 120 or sum(addr == peer for _, addr in recent) >= 30:
            return False
        recent.append((now, peer))
        return True


def reply(start, status, data):
    encoded = json.dumps(data).encode()
    start(status, [("Content-Type", "application/json"), ("Cache-Control", "no-store"),
                   ("Content-Length", str(len(encoded))), ("X-Content-Type-Options", "nosniff")])
    return [encoded]


def application(env, start):
    if env.get("PATH_INFO") == "/api/fundraising":
        if env.get("REQUEST_METHOD") != "GET":
            return reply(start, "405 Method Not Allowed", {"error": "Use GET."})
        try:
            with open("/var/lib/sparechips-round/progress.json") as source:
                snapshot = json.load(source)
            return reply(start, "200 OK", {key: snapshot[key] for key in ("target", "total")})
        except (OSError, ValueError, KeyError):
            return reply(start, "503 Service Unavailable", {"error": "Progress temporarily unavailable."})
    if env.get("PATH_INFO") != "/api/checkout":
        return reply(start, "404 Not Found", {"error": "Unknown endpoint."})
    if env.get("REQUEST_METHOD") != "POST":
        return reply(start, "405 Method Not Allowed", {"error": "Use POST."})
    if env.get("HTTP_ORIGIN") != ORIGIN:
        return reply(start, "403 Forbidden", {"error": "Open checkout on Sparechips."})
    if env.get("CONTENT_TYPE", "").split(";")[0] != "application/json":
        return reply(start, "415 Unsupported Media Type", {"error": "Expected JSON."})
    try:
        size = int(env.get("CONTENT_LENGTH") or "0")
        if not 1 <= size <= 512:
            raise ValueError
        data = json.loads(env["wsgi.input"].read(size))
        cents, attempt = data["amount"], data["attempt"]
        if type(cents) is not int or not 100 <= cents <= 99999999:
            raise ValueError
        if not isinstance(attempt, str) or not ATTEMPT.fullmatch(attempt):
            raise ValueError
    except (ValueError, KeyError, TypeError, UnicodeError):
        return reply(start, "400 Bad Request", {"error": "Enter AU$1 to AU$999,999.99."})
    if not available(env.get("HTTP_X_SPARECHIPS_PEER", "")):
        return reply(start, "429 Too Many Requests", {"error": "Please wait a minute and try again."})

    params = {"ui_mode": "embedded_page", "mode": "payment", "redirect_on_completion": "never",
              "allowed_payment_method_types[0]": "card", "line_items[0][quantity]": 1,
              "line_items[0][price_data][currency]": "aud",
              "line_items[0][price_data][unit_amount]": cents,
              "line_items[0][price_data][product_data][name]": "Sparechips · Back the round",
              "line_items[0][price_data][product_data][description]":
                  "One-time support for the creator’s potato-chip logistics satire. No equity or goods.",
              "metadata[project]": "sparechips"}
    req = Request("https://api.stripe.com/v1/checkout/sessions", data=urlencode(params).encode(),
                  headers={"Authorization": "Bearer " + SECRET, "Stripe-Version": "2026-11-18.endive",
                           "Idempotency-Key": f"sparechips-{attempt}-{cents}"})
    try:
        with urlopen(req, timeout=12) as response:
            session = json.load(response)
        secret = session["client_secret"]
        if not secret or session.get("amount_total") != cents:
            raise ValueError("Unexpected Checkout Session")
    except HTTPError as exc:
        detail = json.loads(exc.read()).get("error", {})
        logging.warning("Stripe refused session: HTTP %s, type=%s code=%s param=%s request=%s",
                        exc.code, detail.get("type"), detail.get("code"), detail.get("param"),
                        exc.headers.get("Request-Id"))
        return reply(start, "502 Bad Gateway", {"error": "Checkout could not start. Please try again."})
    except (URLError, TimeoutError, ValueError, KeyError, OSError):
        return reply(start, "503 Service Unavailable", {"error": "Checkout is temporarily unavailable."})
    return reply(start, "200 OK", {"clientSecret": secret, "publishableKey": PUBLISHABLE})
