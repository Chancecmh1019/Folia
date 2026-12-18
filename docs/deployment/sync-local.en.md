# Run the Folia sync server locally

[繁體中文](sync-local.md) · **English** · [日本語](sync-local.ja.md) · [한국어](sync-local.ko.md)

The sync server is separate from Folia One and is not started by a Cloudflare deployment. This guide runs Docker Compose and SQLite for access from the same computer only. For another device, set up a controlled private network or HTTPS, access controls, and backups separately. Do not expose the server by simply removing the loopback binding.

## Start

Install Docker Compose v2. From the repository root, create `sync-server/.env` with a `SYNC_TOKEN` of at least 32 random characters from a password manager. This token grants read and write access to sync data. Do not commit or share the file. Leave `DASHBOARD_TOKEN` unset. Run these commands in Bash:

```bash
export FOLIA_SYNC_BIND=127.0.0.1
export FOLIA_SYNC_PORT=13000
docker compose -f deploy/docker/compose.sync.yaml config --quiet
docker compose -f deploy/docker/compose.sync.yaml up --build -d
curl --fail http://127.0.0.1:13000/health
```

## Verify

A healthy `/health` response does not verify authentication or data transfer. Enter `http://127.0.0.1:13000` and the same token in Folia on the same computer. Verify upload and restore with disposable data first. If the server does not respond, check container status and the port. Do not post configuration or logs containing credentials in public issues.

## Back up

Stop the service with the same Compose file and the `stop` command, then back up the entire `sync-server/data/` directory, including any SQLite sidecar files. Encrypt the backup and test restoration in an isolated environment. Sync does not replace an independent backup.

[Documentation index](../README.en.md)
