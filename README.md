# Sparechips

A one-page potato-chip logistics satire at [ihavesparechips.com](https://ihavesparechips.com/). The persistent contribution bar opens Stripe-hosted, one-time AUD checkout. Stripe shows the amount and recipient before the visitor pays and handles payment confirmation.

## Preview

From the repository root run `python3 -m http.server 3000 --directory public` and open `http://localhost:3000`. The contribution buttons open **live** checkout, including from a preview.

## DigitalOcean deployment

On an Ubuntu droplet with the root domain and www pointed at it and inbound TCP ports 80 and 443 open, run `sudo bash deploy/ubuntu.sh` from a checkout. The installer publishes only `public/`, keeps earlier releases under `/srv/sparechips/releases`, and configures Caddy to obtain and renew HTTPS certificates. The www hostname redirects to the root domain. The site does not require PHP, a database, or a Stripe secret on the origin.

The original illustrations are in `handoff-assets/`. Web-optimised images, the share preview, and locally hosted fonts are in `public/assets/`. Font licences ship alongside the fonts.
