#!/usr/bin/env bash
# Install a named static site on an Ubuntu Droplet with Caddy.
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
if ! command -v caddy >/dev/null; then
  apt-get update -qq
  DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends caddy
fi
base=/srv/sparechips
install -d -m 0755 "$base/releases" /etc/caddy/sites.d
release=$(mktemp -d "$base/releases/site.XXXXXXXX")
chmod 0755 "$release"
cp -R public/. "$release/"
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
cat > "$site" <<'CADDY'
ihavesparechips.com {
    root * /srv/sparechips/current
    encode zstd gzip
    header X-Content-Type-Options nosniff
    file_server
}
www.ihavesparechips.com {
    redir https://ihavesparechips.com{uri} permanent
}
CADDY
caddy validate --config "$candidate" --adapter caddyfile
old=$(readlink "$base/current" || true)
ln -s "$release" "$release.next"
mv -Tf "$release.next" "$base/current"
install -m 0644 "$candidate" "$config"
if ! systemctl enable --now caddy || ! systemctl reload caddy; then
  install -m 0644 "$backup" "$config"
  if [[ -n "$old" ]]; then ln -s "$old" "$release.previous"; mv -Tf "$release.previous" "$base/current"; fi
  systemctl reload caddy || true
  exit 1
fi
rm -f -- "$candidate"
echo "Sparechips deployed to $release. Caddy provisions HTTPS for both hostnames."
