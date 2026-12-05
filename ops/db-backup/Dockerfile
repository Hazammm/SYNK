# The nightly backup job: Postgres 18 tools (matching the live database) plus the AWS CLI for the bucket.
FROM postgres:18-alpine
RUN apk add --no-cache aws-cli
COPY backup.sh /usr/local/bin/synk-backup
RUN chmod +x /usr/local/bin/synk-backup
# Run the backup and exit; do not start a database server.
ENTRYPOINT []
CMD ["synk-backup"]
