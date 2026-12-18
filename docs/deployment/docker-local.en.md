# Run a local Docker test stack from source

[繁體中文](docker-local.md) · **English** · [日本語](docker-local.ja.md) · [한국어](docker-local.ko.md)

This guide builds the Web and Sync test stack from this repository. It does not download images from upstream maintainers or imply that this distribution publishes Docker images. Cloudflare is separate; your local data is not synced to Folia One.

## Use an isolated Docker environment

You need Docker Engine, Compose v2, OpenSSL, and curl. Run from the repository root in an environment separate from regular services. The Web and Sync ports bind only to `127.0.0.1`. If a port is busy, change `FOLIA_HTTP_PORT` or `FOLIA_SYNC_PORT` and check the matching new port. Leave existing containers alone.

```bash
export FOLIA_IMAGE_NAMESPACE=folia-local
export SYNC_TOKEN="$(openssl rand -hex 32)"
export FOLIA_HTTP_BIND=127.0.0.1 FOLIA_SYNC_BIND=127.0.0.1
export FOLIA_HTTP_PORT=18080 FOLIA_SYNC_PORT=13000
export FOLIA_SYNC_DATA_DIR="$(mktemp -d)"

folia_compose() {
  docker compose -p folia-local-check \
    -f deploy/docker/compose.yaml -f deploy/docker/compose.build.yaml "$@"
}

folia_compose config --quiet
folia_compose build
folia_compose up -d --wait
folia_compose ps
curl --fail --silent --show-error http://127.0.0.1:18080/healthz
curl --fail --silent --show-error http://127.0.0.1:18080/api/healthz
curl --fail --silent --show-error http://127.0.0.1:13000/health
```

## Verify and stop

If health checks pass, open `http://127.0.0.1:18080` on the same computer. This is not a provider authentication or playback test. To stop, run the commands below in the same shell. They do not delete on-disk data or Docker volumes. Sync data is in the temporary directory created for this run; back up anything you need.

```bash
folia_compose down
```

## Deployment boundaries

Only the Web gateway and separate Sync server map ports to the host. The Web API, QQ, and KuGou do not need public ports. Do not expose these test HTTP services to the internet or commit synchronization tokens, API keys, or environment files. This guide follows the current Compose sources; the full reference still includes historical upstream information.

[Base Compose configuration](../../deploy/docker/compose.yaml) · [Local build override](../../deploy/docker/compose.build.yaml) · [Full Docker reference](../../deploy/docker/README.md) · [Cloudflare guide](../../deploy/web/CLOUDFLARE_MIGRATION.md)
