# Nightly database backups

Railway only backs up databases on its Pro plan, so the live site uses this small job instead. Every night it saves a
full copy of the database (`pg_dump`, compressed) into the project's `synk-backups` storage bucket, and keeps the
newest 14 copies.

## How it runs

A Railway service named **db-backup** builds this folder's `Dockerfile` and runs on a cron schedule (`0 3 * * *`, 03:00
UTC). It starts, uploads one backup, removes copies beyond the newest `KEEP_BACKUPS`, and exits. A failed dump exits
with an error, so it shows as a failed run in Railway.

Its variables are references, so no secret is typed or stored by hand:

| Variable | Value |
|---|---|
| `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` |
| `S3_BUCKET` | `${{synk-backups.BUCKET}}` |
| `S3_ENDPOINT` | `${{synk-backups.ENDPOINT}}` |
| `AWS_DEFAULT_REGION` | `${{synk-backups.REGION}}` |
| `AWS_ACCESS_KEY_ID` | `${{synk-backups.ACCESS_KEY_ID}}` |
| `AWS_SECRET_ACCESS_KEY` | `${{synk-backups.SECRET_ACCESS_KEY}}` |
| `KEEP_BACKUPS` | `14` (optional) |

To take a backup now, open **db-backup** in Railway and click **Run now** on the cron schedule.

## Restoring a backup

Restore into a **new, empty** database and check it before pointing the app at it; never restore over live data.

1. In Railway, open **synk-backups** → **Files**, find the backup by its date (`backups/synk-YYYY-MM-DDTHH-MM-SSZ.sql.gz`)
   and download it.
2. Add a new PostgreSQL service to the project (the database to restore into). In its **Settings** → **Networking**,
   add a **TCP Proxy** so your computer can reach it, then copy its public connection URL from **Connect**.
3. On a computer with Docker, from the folder with the download (the tools must be Postgres 18, like the live database):

   ```powershell
   docker run --rm -v "${PWD}:/backup" postgres:18-alpine sh -c "gunzip -c /backup/synk-2026-12-05T03-00-00Z.sql.gz | psql '<public connection URL>' -v ON_ERROR_STOP=1"
   ```

4. Check the data (sign in on a local copy, or count rows), then set **web**'s `DATABASE_URL` to the new database's
   reference variable and remove the TCP proxy.

The dump has no owners or privileges, so it restores under whatever user the new database gives you.
