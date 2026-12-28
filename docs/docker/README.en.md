# DSLKit in Docker

> **Status: local build only.** The images are not published to Docker Hub or any other registry, and no publication is planned until the owner decides. Русская версия: [README.md](README.md).

Two images are built from the repository root:

| File                       | Image             | Contents                                                                                   |
| -------------------------- | ----------------- | ------------------------------------------------------------------------------------------ |
| `docker/Dockerfile.cli`    | CLI               | the `dslkit` command (`check`, `render`, `notations`), no dependencies                     |
| `docker/Dockerfile.server` | standalone server | accounts and project storage (`server/`) and the static site; runs the migrations at start |

## CLI

```powershell
docker build -f docker/Dockerfile.cli -t dslkit-cli .
docker run --rm -v "${PWD}:/work" dslkit-cli check diagram.dsl
docker run --rm -v "${PWD}:/work" dslkit-cli render diagram.dsl --format svg -o diagram.svg
```

The working directory in the container is `/work`; mount the folder with the files there. Exit codes are the same as in [cli/README.md](../../cli/README.md).

## Server with PostgreSQL

Create `.env` next to `docker-compose.yml` (the file is ignored by git):

```text
POSTGRES_PASSWORD=<a long random password>
JWT_SECRET=<32 or more random characters>
# optional: the first administrator (password of 10 characters or more)
ADMIN_EMAIL=
ADMIN_PASSWORD=
# optional: the public address of the site, default http://localhost:4100
SITE_URL=
```

Start:

```powershell
docker compose up --build
```

The site and the API are available at `http://localhost:4100`, the health check at `/api/health`. The port is bound to `127.0.0.1` only. The data is kept in the `dbdata` volume; `docker compose down -v` deletes it.

The CLI can run from the same file as a one-off service: `docker compose run --rm cli check diagram.dsl` (profile `tools`).

Mail (`RESEND_API_KEY`), billing and the other variables are described in [server/README.en.md](../../server/README.en.md); pass them in the `environment` block of the `server` service. For a public deployment put a reverse proxy with HTTPS in front and set `TRUST_PROXY`, `SITE_URL` and `CORS_ORIGINS`.
