#!/bin/sh
set -eu

: "${DATABASE_URL:?Set DATABASE_URL to the dedicated demo database}"
: "${OFFER_SIGNING_KEY:?Set a persistent offer signing key}"

python -m alembic upgrade head
python -m locallink.manage seed-public-demo
export RUN_BOOKING_EXPIRY=true HOSTED_MATCHING_DEMO=1
python -m locallink.manage matching-worker &
exec python -m uvicorn locallink.main:app --host 0.0.0.0 --port "${PORT:-8000}"
