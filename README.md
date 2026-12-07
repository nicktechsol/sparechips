# Sparechips

The chip-shortage satire at [ihavesparechips.com](https://ihavesparechips.com/) accepts voluntary one-time AUD contributions through an embedded Stripe Checkout form. Stripe collects card details in its iframe. The chip and drone drawings use the original compositions in `handoff-assets/`.

## Production

Deploy from a checkout on Ubuntu with `sudo bash deploy/ubuntu.sh`. Caddy provides HTTPS and proxies only `/api/checkout` to the loopback Gunicorn service. The endpoint validates integer cents, limits session creation, and creates idempotent embedded Checkout Sessions. Redirect-based payment methods are disabled.

Before deploying, configure `/etc/sparechips/stripe.env` as a root-owned file with mode 0600 containing `STRIPE_CHIPS_SECRET` (Checkout Sessions write access) and `STRIPE_CHIPS_PUBLISHABLE` for the same Stripe account and mode. Systemd loads these credentials. Store live values only on the host. Previous website releases remain in `/srv/sparechips/releases`.

Run `python3 -m http.server 3000 --directory public` for a local layout preview. Embedded payment testing requires the backend, Stripe keys, and an allowed origin.
