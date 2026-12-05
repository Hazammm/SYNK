#!/bin/sh
# Nightly database backup for the live site, run by a Railway cron service (see ops/db-backup/README.md).
# Dumps the database, compresses it, uploads it to the backup bucket, and keeps the newest KEEP_BACKUPS copies.
set -eu
set -o pipefail

: "${DATABASE_URL:?Set DATABASE_URL}"
: "${S3_BUCKET:?Set S3_BUCKET}"
: "${S3_ENDPOINT:?Set S3_ENDPOINT}"
: "${AWS_ACCESS_KEY_ID:?Set AWS_ACCESS_KEY_ID}"
: "${AWS_SECRET_ACCESS_KEY:?Set AWS_SECRET_ACCESS_KEY}"
keep="${KEEP_BACKUPS:-14}"
prefix="backups/"
s3() { aws s3 --endpoint-url "$S3_ENDPOINT" "$@"; }

name="synk-$(date -u +%Y-%m-%dT%H-%M-%SZ).sql.gz"
pg_dump --no-owner --no-privileges "$DATABASE_URL" | gzip -9 > "/tmp/$name"
size=$(wc -c < "/tmp/$name")
# An empty or tiny file means the dump failed in a way pg_dump did not report.
if [ "$size" -lt 1024 ]; then echo "Backup is only $size bytes; not uploading." >&2; exit 1; fi

s3 cp "/tmp/$name" "s3://$S3_BUCKET/$prefix$name" --only-show-errors
echo "Uploaded $name ($size bytes)."

# Names sort by date, so everything after the newest $keep is old.
s3 ls "s3://$S3_BUCKET/$prefix" | awk '{print $4}' | grep '^synk-.*\.sql\.gz$' | sort -r | tail -n +"$((keep + 1))" | while read -r old; do
  s3 rm "s3://$S3_BUCKET/$prefix$old" --only-show-errors
  echo "Removed old backup $old."
done
