#!/bin/sh
set -eu
# Run from the repository root; publish only the current frontend.
cd "$(dirname "$0")"
out=cloudflare-dist
mkdir -p "$out"
if [ -n "$(ls -A "$out")" ]; then
  echo "Output directory is not empty. Use a clean build checkout." >&2
  exit 1
fi
for file in index.html admin-bookings.html schedule.html customers.html security.html privacy.html index-app-turnstile-r8.js admin-security.js security-login.js admin-bookings-app.js admin-extra.js admin-mail.js admin-policy.js admin-backup-v3.js admin-customer-tools.js schedule-app.js customers-app.js; do
  test -f "$file"
  cp "$file" "$out/$file"
done
cat > "$out/_headers" <<'EOF'
/*
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Referrer-Policy: strict-origin-when-cross-origin
  Cache-Control: no-store
/admin*
  X-Robots-Tag: noindex, nofollow
/customers*
  X-Robots-Tag: noindex, nofollow
/schedule*
  X-Robots-Tag: noindex, nofollow
/security*
  X-Robots-Tag: noindex, nofollow
EOF
cat > "$out/404.html" <<'EOF'
<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ページが見つかりません</title><main><h1>ページが見つかりません</h1><p><a href="/">予約ページに戻る</a></p></main></html>
EOF
echo "Cloudflare static build prepared: 17 application files"
