#!/usr/bin/env bash
# Publish the frontend and a loopback-only checkout service.
set -Eeuo pipefail
cd "$(dirname "$0")/.."
test -s public/index.html && test -s public/assets/site.js
if [[ "$(id -u)" != 0 ]]; then echo "Run this installer as root." >&2; exit 1; fi
for server in nginx apache2; do
  if systemctl is-active --quiet "$server"; then
    echo "$server already serves this host. Configure a dedicated virtual host for public/ before proceeding." >&2
    exit 1
  fi
done
if ! test -s /etc/sparechips/stripe.env; then echo "Configure /etc/sparechips/stripe.env before deploying." >&2; exit 1; fi
if ! command -v caddy >/dev/null || ! test -x /usr/bin/gunicorn; then
  apt-get update -qq
  DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends caddy gunicorn
fi
base=/srv/sparechips
install -d -m 0755 "$base/releases" /etc/caddy/sites.d
release=$(mktemp -d "$base/releases/site.XXXXXXXX")
chmod 0755 "$release"
cp -R public server "$release/"
python3 -m py_compile "$release/server/checkout.py"
chmod -R a+rX "$release"
config=/etc/caddy/Caddyfile
site=/etc/caddy/sites.d/sparechips.caddy
candidate=$(mktemp /etc/caddy/Caddyfile.XXXXXXXX)
backup=$(mktemp /etc/caddy/Caddyfile.previous.XXXXXXXX)
cp "$config" "$backup"
cp "$config" "$candidate"
if ! grep -Fqx "import $site" "$config"; then
  printf '\nimport %s\n' "$site" >> "$candidate"
fi
if [[ -f "$site" ]]; then cp "$site" "$backup.site"; fi
cat > "$site" <<'CADDY'
ihavesparechips.com {
    root * /srv/sparechips/current
    encode zstd gzip
    header X-Content-Type-Options nosniff
    @payments path /api/checkout /api/fundraising
    handle @payments {
        reverse_proxy 127.0.0.1:18742 {
            header_up X-Sparechips-Peer {remote_host}
        }
    }
    handle {
        file_server
    }
}
www.ihavesparechips.com {
    redir https://ihavesparechips.com{uri} permanent
}
CADDY
caddy validate --config "$candidate" --adapter caddyfile
old=$(readlink "$base/current" || true)
old_api=$(readlink "$base/checkout-code" || true)
ln -s "$release/server" "$release.api"
mv -Tf "$release.api" "$base/checkout-code"
install -m 0644 deploy/sparechips-checkout.service /etc/systemd/system/sparechips-checkout.service
install -m 0644 deploy/sparechips-round.{service,timer} /etc/systemd/system/
systemctl daemon-reload
systemctl start sparechips-round.service
systemctl enable --now sparechips-round.timer
ln -s "$release/public" "$release.next"
mv -Tf "$release.next" "$base/current"
install -m 0644 "$candidate" "$config"
if ! systemctl enable sparechips-checkout || ! systemctl restart sparechips-checkout || ! systemctl enable --now caddy || ! systemctl reload caddy; then
  if [[ -f "$backup.site" ]]; then install -m 0644 "$backup.site" "$site"; fi
  install -m 0644 "$backup" "$config"
  if [[ -n "$old" ]]; then ln -s "$old" "$release.previous"; mv -Tf "$release.previous" "$base/current"; fi
  if [[ -n "$old_api" ]]; then ln -s "$old_api" "$release.old-api"; mv -Tf "$release.old-api" "$base/checkout-code"; fi
  systemctl try-restart sparechips-checkout || true
  systemctl reload caddy || true
  exit 1
fi
rm -f -- "$candidate"
echo "Sparechips deployed to $release. Caddy provisions HTTPS for both hostnames."
