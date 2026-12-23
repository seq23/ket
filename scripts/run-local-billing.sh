#!/usr/bin/env bash
set -euo pipefail

export CLOUDFLARE_DEV_REGISTRY_PATH="$PWD/.wrangler/registry"
export WRANGLER_LOG_PATH="$PWD/.wrangler/billing.log"
export WRANGLER_SEND_METRICS=false
mkdir -p .wrangler
wrangler d1 migrations apply ket-purchases-local --local
tsx scripts/seed-local-media.ts
exec wrangler dev --local --ip 127.0.0.1
