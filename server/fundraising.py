"""Publish an atomic fundraising snapshot from Stripe's paid Checkout Sessions."""
import json
import os
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

STATE = Path("/var/lib/sparechips-round")
OPENING = 1236000
TARGET = 10000000


def paid_total(secret):
    query = {"limit": 100, "status": "complete"}
    total = 0
    while True:
        request = Request("https://api.stripe.com/v1/checkout/sessions?" + urlencode(query),
                          headers={"Authorization": "Bearer " + secret,
                                   "Stripe-Version": "2026-11-18.endive"})
        with urlopen(request, timeout=20) as response:
            page = json.load(response)
        for session in page["data"]:
            if (session["livemode"] and session["payment_status"] == "paid"
                    and session["mode"] == "payment" and session["currency"] == "aud"
                    and session.get("metadata", {}).get("project") == "sparechips"):
                total += session["amount_total"]
        if not page["has_more"]:
            return total
        query["starting_after"] = page["data"][-1]["id"]


def publish(amount):
    path = STATE / "progress.json"
    try:
        baseline = json.loads(path.read_text())["baseline"]
    except FileNotFoundError:
        baseline = amount
    snapshot = {"baseline": baseline, "total": OPENING + amount - baseline, "target": TARGET}
    temporary = path.with_suffix(".tmp")
    temporary.write_text(json.dumps(snapshot))
    temporary.replace(path)


if __name__ == "__main__":
    publish(paid_total(os.environ["STRIPE_CHIPS_SECRET"]))
