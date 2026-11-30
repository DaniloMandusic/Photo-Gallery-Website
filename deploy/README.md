# Docker and Coolify operations

Implemented configuration; **not deployed**. Local container verification is currently blocked by the host's WSL virtualization failure (details below).

## Layout and guarantees

`compose.yaml` is the server configuration. It builds React with Node 24, serves the output with Nginx on container port 80, and proxies `/api` unchanged to FastAPI on internal port 8000. Uvicorn runs exactly one worker, without reload. There are no host ports in this file. Nginx receives no database/media mount. Only FastAPI can serve database-referenced, published media.

The backend runs as UID/GID 10001, with `/data` owned by that user in its image. A new named volume inherits that ownership. `gallery-data:/data` holds `gallery.sqlite3` and `media/` together. Startup migrates an empty database; it never imports albums. Keep one backend replica, one writer, and stop-first deployments. Restart/recreation invalidates login sessions. Readiness checks test Nginx separately and query the backend gallery/database; Docker marks unhealthy containers but does not automatically restart them solely for failing health checks. `unless-stopped` restarts exited processes.

The root `.dockerignore` is an allowlist. Both images exclude `.env`, SQLite, media, local snapshots, historical JSON, legacy `frontend/public/photos`, dependencies, caches, plans, and Git metadata. Only the favicon is copied from public assets. Dependencies use the existing lockfile/pins; base images use maintained Node 24, Python 3.12 Bookworm, and Nginx stable tags. Resolve and record image digests for a release after successful Linux builds; tags alone do not make builds fully reproducible.

Nginx accepts up to 102 MiB per request and allows 300 seconds between body/upstream reads/writes. FastAPI retains its stricter 101 MiB multipart, 100 MiB combined, 20 MiB/photo, 30-photo, and pixel limits. Streaming request forwarding preserves backend authorization/validation; API error responses are never replaced with SPA fallback. Proxy cookies, Origin, and cache headers retain application defaults. The Docker DNS resolver refreshes backend addresses after recreation. Coolify/CDN limits must also permit these uploads.

## Local Windows setup

Use Docker Desktop with a working Linux engine (`docker version` must show a Server section). The helper uses the existing backend virtual environment and `python-dotenv`; once built, containers need no host Node/Python to run. Commands below are from the repository root.

First **stop every process that writes the source gallery**, including development Uvicorn and import/maintenance tools. Keep them stopped throughout the copy. The helper's `--source-stopped` flag is your confirmation, not an automatic process shutdown. It respects process-level `GALLERY_DATABASE`/`GALLERY_MEDIA_ROOT` overrides, just like the backend. Check those overrides before copying. Do not stop unrelated processes.

```powershell
& backend/.venv/Scripts/python.exe deploy/local.py prepare --source-stopped
& backend/.venv/Scripts/python.exe deploy/local.py compose config --quiet
& backend/.venv/Scripts/python.exe deploy/local.py compose up --build --detach --wait
```

Open **http://localhost:8080** and `/admin`. Only `127.0.0.1:8080` is published. Use `localhost`, because `http://127.0.0.1:8080` is deliberately not an allowed login Origin. Local cookies are non-Secure; the exact Origin is `http://localhost:8080`.

The isolated copy is `.local/docker/gallery/`, ignored by Git and Docker. It contains a separate database and media files; test writes never target `backend/storage`. Preparation refuses an existing destination, nonempty WAL/journal, symlinks in media, mismatching source/copy hashes, or failed database integrity. A failed preparation may leave a partial directory: inspect it and choose a new `--directory` rather than merging/overwriting. Hash comparison detects changes but is not a substitute for stopping writers. The sibling `gallery-source-hashes.json` records the source database/media hashes. Existing local `.env` and source files are never modified.

The launcher loads the password through the same authentication reader as the app (process environment wins over `backend/.env`, interpolation disabled), then passes it in the subprocess environment. It uses an empty, secret-free Compose env file. Do not use `--env-file backend/.env`: dotenv escaping rules differ. Dollar signs, quotes, backslashes, and leading/trailing spaces must remain literal. Never print `docker compose config`, `docker inspect` environment entries, or credentials; use `config --quiet`. Compose's rendered configuration doubles dollar signs for serialization; that is not an extra character in the intended runtime value.

```powershell
# Stop, keeping the isolated storage
& backend/.venv/Scripts/python.exe deploy/local.py compose down
# Recreate, preserving data but invalidating sessions
& backend/.venv/Scripts/python.exe deploy/local.py compose up --detach --force-recreate --wait
```

For an independently empty collection (do not run simultaneously on port 8080):

```powershell
& backend/.venv/Scripts/python.exe deploy/local.py --directory empty --project gallery-empty prepare --empty
& backend/.venv/Scripts/python.exe deploy/local.py --directory empty --project gallery-empty compose up --build --detach --wait
# /api/albums must return [] before any upload
& backend/.venv/Scripts/python.exe deploy/local.py --directory empty --project gallery-empty compose down
```

On Linux, a bind-mounted copy must be writable by UID/GID 10001. Set ownership on the **isolated copy only**, never the original gallery. Named server volumes receive image directory ownership automatically; restored volumes may need ownership repair.

## Repeatable local acceptance

With port 8080 free, prepared storage, and no existing `gallery-verification` containers:

```powershell
& backend/.venv/Scripts/python.exe deploy/smoke.py
# Repeat with independently prepared empty storage
& backend/.venv/Scripts/python.exe deploy/smoke.py empty
```

This builds and runs the actual containers using a generated test password containing whitespace, dollars, and quotes. It checks routes/assets, all copied media, login/logout, unauthorized/cross-origin rejection, invalid/oversized uploads, a supported 100 MiB combined upload, creation/reordering/deletion, recreation persistence/session revocation, and API downtime/recovery. It stops its containers in `finally`, preserves storage, and never removes volumes. Failed runs can leave test albums in the isolated collection for inspection. It does not replace the manual/browser or image-audit checks below.

Before calling local acceptance complete:

1. Run backend tests/pip check and frontend lint/build (commands in the root README). Confirm source database/media hashes still match the saved manifest, and that credentials are unchanged.
2. Confirm the empty collection is `[]` before mutations. Inspect running mounts/ports privately: backend `/data` must resolve to the isolated directory and backend port 8000 must have no host binding.
3. Audit final images and build layers privately, without dumping environment values. Verify no `.env`, SQLite files, gallery JPEGs, storage snapshots, or credentials, including in frontend assets. Confirm SQL migrations and only expected public assets are present. The source allowlist is not a substitute for auditing built images.
4. Run the smoke script; inspect Linux user permissions and health. Exercise draft/unreferenced-media privacy with disposable fixtures (the backend regression suite covers these rules).
5. At desktop and phone widths, check copied album covers/viewer/navigation, keyboard login/logout, direct `/admin`, refresh, upload/reorder/delete and cancellation, empty/loading/error states, backend downtime Retry, and session expiry while editing. Check all supported upload sizes through the full proxy chain.

## Coolify preparation (no live deployment performed)

Use a **Git-based Docker Compose Application**, repository base directory `/`, Compose location `/compose.yaml`. Do not select `compose.local.yaml` or upload local `.env`, `.local`, or storage. Commit/push the deployment source through your normal workflow before selecting a revision; this task does not commit, push, or deploy it.

Set the domain on the **frontend service**: HTTPS, hostname `photo.sidro.space`, internal port **80**, root path. In a UI using a single URL field, `https://photo.sidro.space:80` selects container port 80; visitors still use HTTPS port 443. Do not assign a backend domain or publish host port 8000. Coolify handles TLS; configure DNS and firewall access to its proxy before deployment. See official [Compose application configuration](https://coolify.io/docs/applications/builds/docker-compose) and [domain routing](https://coolify.io/docs/core/networking/domains).

Add `GALLERY_OWNER_PASSWORD` in Coolify's **Normal** environment editor. Enter the exact desired password with no wrapper quotes. Set **Runtime available**, **Build time unavailable**, and **Interpolation: Literal**; retain value hiding in logs. This avoids expanding `$` references and preserves meaningful quotes/spaces. Never add it as a Docker build argument or Vite variable. Confirm the installed Coolify version supports these controls; if it does not, pause deployment and resolve literal transport before using a password with special characters. Current official [environment documentation](https://coolify.io/docs/applications/configuration/environment-variables) describes the flags. The Compose file fixes server auth to `GALLERY_AUTH_LOCAL_HTTP=0` and `GALLERY_AUTH_ORIGINS=https://photo.sidro.space`.

Review parsed Compose privately. Exactly one backend, one frontend; no reload; only frontend routed. Keep automatic/preview deployments off for initial rollout, and disable overlapping/rolling replicas: stop the old backend before starting the new one. `deploy.replicas: 1` and `update_config.order: stop-first` express the intent, but a platform's rollout orchestration still needs verification. Do not run two Coolify resources against the same storage.

Keep the Compose-managed `gallery-data` volume at `/data`. Coolify may prefix its actual name: record that resolved name and server location. A **new** volume starts empty; do not seed or copy the local collection. Reuse the same resource/project/volume across redeployments. Changing the resource identity can allocate another empty volume; inspect mounts before treating that as data loss. See official [persistent storage guidance](https://coolify.io/docs/applications/configuration/persistent-storage). Storage is not a backup, and no automatic backup service is included.

Pending authorized live rollout: confirm actual Coolify version/proxy, DNS, certificate and HTTPS redirects; verify empty initial gallery, Secure/HttpOnly/SameSite cookies, login/logout and origin rejection, maximum-size upload through all proxies, private-media restrictions, and content persistence/session invalidation across stop-first redeployment. Confirm a backup/restore to isolated storage. No live domain, certificate, credential, or server state was checked here.

## Backup and restore

Stop the backend writer first (brief maintenance downtime); leave it stopped for the whole backup. Copy/archive **all of `/data`**, including SQLite, media, and any database sidecars, to a protected destination outside the live volume. Record application revision and volume identity. Start the backend afterwards. Nginx can stay up but API requests fail during maintenance.

Restore the complete matching database/media set to a new or explicitly selected stopped volume, preserve the old volume until validated, set ownership to UID/GID 10001, and start a compatible application revision. Validate database integrity, album counts, and media before routing traffic. Never restore only metadata or only photos. Ordinary container recreation and `compose down` retain named volumes; `down --volumes`, deleting the Coolify storage/resource with volume removal, or deleting a local bind directory can permanently remove content. Do not use those operations for routine redeployments. Automated backups and a proven server restore remain future operational work.

## Actual verification on 2026-11-30

The original backend was not running when the local collection was copied. Prepared `.local/docker/gallery` with source/copy SHA-256 equality. Application tests and copy-helper tests, frontend lint/build, and pip compatibility are recorded in the root README. Both actual Compose variants parse; backend host-port absence and local bind replacement were inspected without printing credentials. Synthetic password rendering preserves special characters (Compose escapes dollars in serialized output); actual container environment/login remains pending.

Docker Desktop was started, but its Linux engine cannot start: WSL reports `HCS_E_HYPERV_NOT_INSTALLED` and unavailable virtualization/Virtual Machine Platform. An actual Compose build was attempted; no successful images or running stack resulted. Enable the necessary host virtualization support and restart Docker (possibly Windows) before retrying. Host firmware/Windows feature changes were not made. Therefore Linux dependency installation, image/layer audits, Nginx runtime behavior, container permissions/persistence, smoke checks at localhost:8080, and browser acceptance remain **unverified**. The smoke script is prepared but could not run against containers. Live Coolify deployment is intentionally pending.
