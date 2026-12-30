# Photo Gallery

App running on: [mihajlo.photos](https://mihajlo.photos)

A photography portfolio using React, TypeScript, Vite, plain CSS, FastAPI, SQLite, and backend-managed JPEG files. A minimal owner CMS is available at `/admin`. Password-only authentication protects `/admin` and every CMS write. The owner reports production running at `https://mihajlo.photos`; the production allowed origin has been updated for that domain, with redeployment and live admin login verification pending. Historical local container acceptance was blocked by WSL virtualization. See [Docker and Coolify operations](deploy/README.md) for isolated localhost:8080 testing and the empty-gallery server setup.

## Run locally

Prerequisites: Node.js 24 LTS (or compatible newer LTS), Python 3.12, Git. Commands use PowerShell from the repository root.

```powershell
# Initial dependency installation
npm.cmd ci --prefix frontend
py -3.12 -m venv backend/.venv
& backend/.venv/Scripts/python.exe -m pip install -r backend/requirements.txt

# Optional explicit schema initialization; startup also applies migrations
& backend/.venv/Scripts/python.exe -m backend.app.storage

# Terminal 1: backend
# First-time clone setup: copy backend/.env.example to backend/.env
# and set GALLERY_OWNER_PASSWORD there. This workspace is already configured.
& backend/.venv/Scripts/python.exe -m uvicorn backend.app.main:app --reload --host 127.0.0.1 --port 8000

# Terminal 2: frontend
cd frontend
npm.cmd run dev
```

Open the URL Vite prints (normally http://localhost:5173). Development and `npm.cmd run preview` proxy `/api`, including images, to `http://127.0.0.1:8000`. The separate Docker setup uses Nginx for production routing. No CORS configuration is needed for either same-origin proxy.

| Backend URL | Purpose |
| --- | --- |
| `/api/health` | `{"status":"ok"}` |
| `/api/albums` | Ordered published albums with mixed `items` and a legacy `photos` list; empty collection returns `[]` |
| `/api/media/{photo_id}/{thumbnail,preview,viewer}` | Referenced JPEG of a published album |
| `/docs` | API documentation |

Public `/api/albums` and media routes remain read-only. Backend failures produce unsuccessful responses rather than empty collections. React displays loading, empty, and retryable error states without falling back to sample JSON. Keep local development servers bound to loopback. Production deployment configuration and its pending verification are described in [deployment operations](deploy/README.md).

## Owner password and sessions

No username, hash-generation command, or account registration is required. Set `GALLERY_OWNER_PASSWORD` to your chosen password in the backend process environment or in Git-ignored `backend/.env`. Authentication automatically reads that file relative to the backend source, regardless of the working directory. Process environment values take precedence, including an explicitly empty value. Passwords are treated literally without variable interpolation or trimming; any nonempty value up to 1024 characters is accepted, with no complexity rules. Keep the password out of tracked source and all frontend/Vite variables. `backend/.env.example` is a secret-free setup template; do not overwrite an existing `.env` when copying it.

The configured password remains backend-only; login compares fixed-size digests in constant time. The old `GALLERY_OWNER_PASSWORD_HASH` variable and interactive hash helper are no longer used. Missing/empty/invalid settings lock the admin API with 503 while public browsing remains available. Change the environment variable or `.env` password and restart the backend to change/recover access and revoke sessions. `.env` edits require an explicit restart; do not rely on development reload watching the file. No recovery UI or password database table exists.

`GALLERY_AUTH_LOCAL_HTTP=1` explicitly enables non-Secure cookies for loopback development only. Its default allowed origins are `http://localhost:5173`, `http://127.0.0.1:5173`, `http://localhost:4173`, and `http://127.0.0.1:4173`. If Vite selects a different port, set `GALLERY_AUTH_ORIGINS` to a comma-separated list of exact origins in the backend terminal and restart. Include no trailing slashes or paths. Explicit local mode rejects non-loopback origins.

For any future HTTPS setup, unset `GALLERY_AUTH_LOCAL_HTTP` and set `GALLERY_AUTH_ORIGINS` to the exact HTTPS frontend origin(s). Secure cookies are the default; HTTPS origins are required outside explicit local mode. No arbitrary Host/forwarded-header origin inference or CORS permission is used. Every state-changing admin request, including login/logout and cleanup retry, must carry exactly one allowed `Origin`; missing, `null`, duplicated, or untrusted origins receive 403. Direct API clients must send it too. This is the cross-site request protection; no separate CSRF token is required.

Login issues an opaque random 256-bit token in an HttpOnly, SameSite=Strict cookie scoped to `/api/admin`, with no Domain or persistent lifetime. Sessions expire after **eight hours from login**, never slide, and are revoked by logout or backend restart. Browser session restoration can retain a cookie; server expiry is authoritative. Re-login rotates the current cookie. At most 32 sessions are retained; another login evicts the session expiring first. Sessions and throttling are in memory and require **one backend process/worker**. Multiple workers/replicas are unsupported.

Login allows five well-formed attempts per rolling minute globally, including successful attempts. Further attempts receive 429 and `Retry-After: 60`; wait one minute and retry. The bounded bucket trusts no client or forwarded IP and recovers automatically. An attacker can consume this shared allowance while actively sending requests; it is basic throttling, not an availability guarantee. A restart clears it.

| Auth endpoint | Contract |
| --- | --- |
| `POST /api/admin/login` | JSON `password` only; 4 KiB request cap, 1-1024 characters; returns `authenticated` and `expires_in` |
| `GET /api/admin/session` | 200 with remaining seconds, or 401 when signed out/expired |
| `POST /api/admin/logout` | Revokes current token and clears matching cookie; repeatable even when already signed out |

All admin responses, including errors, use `Cache-Control: no-store`. CMS authorization runs before body parsing, image processing, or storage mutation. An already-authorized operation may finish if logout/expiry occurs during processing.

The login screen checks sessions before exposing the CMS. Connection/configuration failures offer Retry separately from signed-out status. Wrong passwords and throttling have explicit feedback. Refresh retains valid login; expiry or a later CMS 401 shows the password form. While the page stays open, hidden/inert CMS state keeps selected files and the creation request ID, including an uncertain creation's locked selection. Logging in never automatically resubmits a mutation. Retry explicitly after login; reloading still loses local form state. Logout failures are reported as unconfirmed, not successful.

## Minimal local CMS

Open `/admin` on the Vite URL and log in with the owner password. Choose **Add album**, enter a title and select at least one JPEG. Paste a video link and choose **Add video** for each optional video. Move items earlier or later in the same list. **Cover** follows the first photo, skipping videos. **Opens first** follows item one. Replacing photos keeps videos in order and appends new photos after them. Create album immediately publishes the complete album.

Add up to **20 public video links** per album, up to 512 characters each. Accepted HTTPS forms are `youtube.com/watch?v=ID` (also www or m), `youtu.be/ID` and `vimeo.com/ID` (also www, optional trailing slash). YouTube IDs have 11 letters, digits, underscores or hyphens. Vimeo IDs have 1–12 digits without leading zeros. Optional `si`, `t`, `feature` and `share` parameters are discarded. Playlists, private access, iframe HTML, video uploads and other providers are unsupported. The backend validates syntax locally and never requests the link. Playback depends on provider permissions and availability.

Stored albums have only Move up, Move down, and Delete controls. Moves save immediately; boundary buttons are disabled. Delete asks for confirmation with the title and photo/video counts. Cancel changes nothing. Existing titles, items, and item order cannot be edited: delete and recreate to change them. View gallery performs a fresh visit; already-open tabs retain their fetched snapshot until refreshed.

Upload limits: **JPEG content only; 1–30 photos; 20 MiB per photo; 100 MiB combined; 40 million decoded pixels per photo; trimmed title 1–120 characters**. The incoming multipart request is capped at 101 MiB including overhead, even without Content-Length. Pillow decodes images, normalizes orientation, strips metadata, and writes 240/960/1920px maximum-long-edge variants without upscaling. Storage IDs are generated independently of filenames. New alt text uses album title and photo number, not filenames; these fallbacks do not describe image contents. Original uploads on the owner's computer are untouched.

The form shows upload/processing status and disables conflicting controls. Validation failures retain the selection. An uncertain network/server result locks the selection and offers Retry same creation. Durable request IDs and content fingerprints prevent ordinary/concurrent retries from creating duplicates. Keep the page open until confirmed: reloading loses the local form/request ID, so check the saved list before creating again. Upload resuming and percentage progress are not implemented.

| Write endpoint | Contract |
| --- | --- |
| `POST /api/admin/albums` | Multipart `title`, UUID `request_id`, repeated `photos`, optional JSON text field `items`; returns album `id` |
| `PUT /api/admin/albums/order` | JSON `ids` and `previous` arrays of all published album IDs; rejects missing, duplicate, unknown, or stale ordering |
| `DELETE /api/admin/albums/{album_id}` | Repeatable deletion/cleanup; returns `deleted`, `cleanup_pending`, and `message` |

Omit `items` for legacy upload order. Otherwise send a JSON array up to 16 KiB, for example `[{"type":"video","url":"https://vimeo.com/123456789"},{"type":"photo","index":0}]`. Reference every uploaded JPEG exactly once by zero-based index. Retries compare the title, ordered photo content and canonical provider/ID pairs. Changing order or video identity under the same request ID returns 409.

Public album `items` have stable `id` and `type`. Photos include `alt`, `thumbnail`, `preview` and `viewer`. Videos include `provider` (`youtube` or `vimeo`) and `video_id`. The compatibility `photos` field contains only the ordered photo entries.

All variants are staged privately before album metadata and the creation receipt commit together. Ordinary failures roll back and clean up prepared files. SQLite and the filesystem cannot share a transaction: a crash between rename and commit, or a cleanup failure, can leave private orphans. Stop the backend and compare files with database references before removing orphans manually; never remove a populated media directory to retry creation.

Deletion first commits metadata removal and a durable `media_cleanup` queue, revoking public access. It then removes recorded JPEG paths, protecting files still referenced elsewhere. Locked/unsafe files produce an explicit warning and Retry deletion / file cleanup button. Pending paths survive restarts. After a page reload, inspect `media_cleanup` and retry DELETE with its album ID once the filesystem issue is resolved. A warning means the album is removed but some private files remain. There is no trash/undo.

## Persistent local storage

Defaults are resolved relative to the backend source, independent of the working directory:

- `backend/storage/gallery.sqlite3`: metadata, ordering, publication state, schema version, and initial-import marker.
- `backend/storage/media/`: image files; imported samples are under `albums/<album-id>/`.

These paths survive backend restarts and frontend builds and are Git-ignored. Optional `GALLERY_DATABASE` and `GALLERY_MEDIA_ROOT` environment variables override them; use absolute paths and set the same values in the importer and backend terminals. Relative overrides resolve against the process working directory. Storage variables are read from the process environment only; the authentication-only `backend/.env` loader does not change database/media paths or importer configuration.

SQLite uses Python's standard library, foreign keys, transactional numbered SQL migrations in `backend/app/migrations/`, and `PRAGMA user_version`. Startup applies pending migrations without seeding or resetting content. A newer unsupported database version fails startup.

Media routes look up photo/variant records and their album publication status on every request. They reject missing records/files and unsafe paths, including resolved paths outside the media root. No directory or static storage mount exists. Album and successful media responses use `Cache-Control: no-store`, so fresh reads reflect changes and unpublishing. Already downloaded/displayed bytes cannot be revoked. CMS operations write storage through the backend; direct maintenance remains a trusted local operation.

## Initial sample import

The original collection contains Mountains & Snow (6 photos), Lakeside Walks (5), and City Visits (4). Each photo has thumbnail, preview, and viewer JPEG variants, with maximum long edges of 240, 960, and 1920 pixels (no upscaling). These are illustrative samples, not verified geographic series or claims about the owner's work.

For an **unimported** local collection with the original JSON and prepared files available:

```powershell
& backend/.venv/Scripts/python.exe -m backend.app.import_samples --metadata frontend/src/data/sample-albums.json --source-public frontend/public
```

The command validates JSON with strict typed Pydantic models (already installed with FastAPI), reporting field-specific errors without coercing invalid types. It also checks duplicate IDs, expected source paths, and JPEG inputs, stages and hash-checks copies, then inserts metadata in one transaction. Samples are imported as published. It requires an empty collection and refuses an existing destination `media/albums` directory. Missing inputs/copy failures do not commit a partial collection. A crash or commit failure after the directory rename can leave an orphan `media/albums`; inspect and move that directory aside before retrying against an empty database. Never remove a populated collection to force an import.

A successful import records a durable marker. Every later run reports already imported and leaves all data/files unchanged, even if source inputs are gone. It is not a synchronization, repair, or content-update tool.

This workspace has already imported all 3 albums, 15 photos, and 45 variants. After verifying source/destination SHA-256 hashes, the 45 frontend copies were removed. The JSON remains an ignored historical import input; neither it nor `frontend/src/data/albums.ts` is a runtime dependency. All required frontend types, importer, migrations, and tests live in tracked source locations.

The existing ignore rules also exclude sample inputs, scripts, and feature plans. A fresh clone starts with an empty gallery unless supplied with a database/media backup or the original import inputs. Do not regenerate images for ordinary startup or rerun the legacy preparation script into `frontend/public`: that would reintroduce public static copies. Original source photos were not accessed or changed.

## Manual maintenance and backups

On Windows, imported files inherit the media directory's permissions so the account running FastAPI can read them. The importer uses an ordinary staging directory: Python's owner-only temporary-directory permissions can otherwise survive a rename and cause media 404 responses under a different account. The initial workspace import's permissions were repaired on 2026-11-27; all 45 media URLs then returned HTTP 200 through both the running backend and Vite. A Windows ACL regression test covers future imports.

Stop the backend before file moves, multi-step maintenance, or backups. Back up **both** the SQLite database and entire media directory together outside disposable build output. Restore both together and start the backend with the matching paths. See [container backup/restore precautions](deploy/README.md#backup-and-restore). Automated backups and a verified server restore remain future work.

Use a SQLite editor with foreign keys enabled, or Python's built-in `sqlite3`. For example, from the repository root, update an album title/order without rebuilding React:

```powershell
@"
from backend.app.storage import Storage, connect
with connect(Storage.from_environment()) as db:
    db.execute('UPDATE albums SET title = ?, position = ? WHERE id = ?',
               ('Mountains & Snow', 0, 'mountains-and-snow'))
"@ | & backend/.venv/Scripts/python.exe -
```

- `albums`: stable `id`, `title`, nonnegative `position`, `published` (0 or 1; defaults to 0).
- `photos`: globally unique stable `id`, `album_id`, `alt`, nonnegative `position`.
- `variants`: `photo_id`, `role` (`thumbnail`, `preview`, `viewer`), unique relative `path` inside the media root, positive actual `width`/`height`. Supply all three roles for every photo. JPEGs only. Use lowercase hyphenated IDs as in the samples.
- Migration 003 adds `videos` with a stable ID, album foreign key, provider, video ID and position. Album deletion cascades to video rows. No video files are stored. Existing photos, variants and receipts remain in place.
- Photos and videos share one position sequence per album. Ordering uses `position`, then `id` for ties. Keep at least one photo per album. The homepage skips albums without photos.

Use `/admin` for ordinary creation, deletion, and album ordering. For advanced manual maintenance, prepare the three JPEG files outside the frontend, create a draft album and related photo/variant rows in a transaction, verify paths/dimensions, then set `published = 1`. To unpublish, set it to 0. Keep paths relative with forward slashes; do not use symlinks, absolute paths, traversal, or the database file as media. There is no draft/owner-preview UI. Migration 002 adds creation receipts and pending cleanup records without resetting content. Refresh the page after maintenance to fetch updated content; no frontend rebuild is required. The open viewer retains its fetched snapshot until reload.

## Gallery behavior

The existing black portfolio layout is preserved: three columns on desktop, two at 1000px and below, one at 600px and below. Covers are cropped 3:2 previews with accessible album names and no visible titles beneath them. Every opening starts at item 1, even when videos precede the cover.

Click, Enter, or Space opens a cover. The fullscreen viewer shows the uncropped photo or selected video, album title and item count. On every screen, a single horizontal row below the selected item contains the entire album in order. Five thumbnails fit at a time, or fewer for shorter albums. Scroll the row to browse without changing the selection. Click or tap a thumbnail, or focus it and press Enter or Space, to select it.

Previous/Next and Left/Right wrap within the album and bring the highlighted thumbnail into view. Single-item albums disable navigation. Arrow keys move focus with the selection when a thumbnail has focus. Tab cycles within the dialog. Close or Escape restores cover focus and page scroll position.

The filmstrip uses local play tiles with provider names. Only selecting a video (including opening at one) loads a third-party iframe from `www.youtube-nocookie.com` or `player.vimeo.com`, which contacts the provider before playback. Press Play to start. Tab and Shift+Tab enter and leave the player. Its own shortcuts apply while focused. Changing items or closing removes the player. If an embed fails, use the provider link below it. Cross-origin errors may be visible only inside the player.

The homepage renders only cover previews. The first three load eagerly. Opening the viewer loads only the selected large image and requests the first five thumbnails eagerly. Later covers and thumbnails use native lazy loading, so browsers may fetch them before they become visible. A slow or failed image shows its own status and leaves navigation available.

## Checks and current verification

```powershell
# Repository root
& backend/.venv/Scripts/python.exe -m unittest discover -s backend/tests -v
& backend/.venv/Scripts/python.exe -m pip check
git diff --check

# frontend/
npm.cmd run lint
npm.cmd run build
npm.cmd run preview
```

Mixed-media verification (2026-12-30) passed 40 backend tests with one Windows symlink skip, frontend lint/build and dependency checks. Isolated desktop and mobile-width Edge checks passed for creation, cover and opener order, retry, navigation, player removal and YouTube playback. Vimeo returned rights and connection errors, so playback remains unverified. A transient Windows staging rename failure recovered through Retry same creation. See [milestone results](docs/PLAN.md#2026-12-30---mixed-media-albums) for details.

Historical storage-milestone verification (superseded by the CMS checks below): 9 backend tests passed; 1 symlink test skipped because Windows did not permit symlink creation. Tests use disposable storage and cover ordering, byte responses, import reruns/failures, migrations, constraints, draft/media filtering, read-only routes, traversal, missing files, backend failures, and persistence across fresh application connections. A manual title/order edit and replacement media survive migration/import reruns and appear through a fresh API application without rebuilding the frontend. Lint, production build, dependency compatibility, and diff whitespace checks passed.

Real-data checks: exactly 3 albums/15 photos/45 variants imported; all 45 source/destination hashes and actual JPEG dimensions verified; repeat import left content unchanged; all 45 images served successfully through the live Vite/FastAPI proxy; migrated album images absent from frontend public assets and rebuilt output.

Browser automation and its Windows fallback both failed to connect to the native pipe. Desktop/phone visual checks, all-album viewer navigation, keyboard/focus/scroll behavior, reopen-at-first-photo, cache-disabled request patterns, delayed loading, downtime/Retry recovery, and missing-image recovery remain unverified in a browser. Source preservation and HTTP/tests do not substitute for these checks.

See [project guidance](AGENTS.md), [milestone status](docs/PLAN.md), and the local [feature plan](plans/local-storage-api-plan.md). Owner authentication is implemented; existing-album editing, AI image generation, cloud services, and hosting are not implemented. See the local [minimal CMS plan](plans/minimal-cms-plan.md) for this milestone.

Additional restart verification (2026-11-27): after stopping and starting the actual backend process, all album metadata/order matched the import input and all 45 HTTP image responses matched persistent files byte-for-byte through Vite. Documentation local links resolve. The obsolete ignored frontend/src/data/albums.ts module was removed, and lint/build passed again without it. Temporary verification servers were stopped.


### 2026-11-27 ? Minimal local CMS verification

Implemented `/admin`, complete immediate JPEG album creation with creation-only photo ordering, confirmed deletion, and immediate album moves. The first photo remains cover/opening image. Public gallery component and styles are unchanged. At that historical milestone authentication and hosting were deferred. The 2026-11-30 authentication work below supersedes unauthenticated writes. Existing-album editing, saved drafts, publication controls, captions editing, and broader CMS features remain unimplemented.

Checks: 24 backend tests passed, with one existing Windows symlink-permission test skipped (25 total). Coverage includes real JPEG order/dimensions/orientation/metadata removal, count/byte/pixel/body limits including chunked requests, invalid images, processing/rename/transaction/commit failures, concurrent/repeated creation, deleted receipts, stale/invalid ordering, cleanup failures/retry/isolation, draft/staging privacy, and Windows ACL inheritance. One test run hit a transient Windows access-denied error on directory rename; creation returned a recoverable 503 with no published album, and the full rerun passed. This remains a possible retryable filesystem limitation. `pip check`, frontend lint/build, and whitespace checks passed.

Live HTTP verification used a disposable copy of all 3 existing albums / 15 photos / 45 variants through Vite preview on isolated ports. Verified `/admin` serves, ordered three-photo creation appends immediately, duplicate retry returns the same album, moves persist across a confirmed backend process stop/restart, deletion removes only the test album, and old media URLs return 404. All 45 original media responses remained byte-identical. All 46 original storage file hashes were unchanged during the successful isolated run; verification servers were stopped.

Verification incident: an initial readiness check accepted the already-running backend on port 8000. It added and deleted only the generated test album and shifted existing album positions. Removed its creation receipt and restored the existing album positions to 0/1/2; existing photos and variants were retained. Subsequent verification used separate ports, refused occupied ports, checked process liveness, and confirmed the backend was unreachable before restart. The running backend applied additive migration 002; no content reset or reimport occurred.

Interactive browser acceptance remains blocked: both the browser tool and Windows Computer Use fallback returned a missing native-pipe connection error. Desktop/phone layout, selection/reordering controls, confirmation cancellation, keyboard/focus/scroll behavior, viewer navigation and first-photo reopening, and loading/error/retry interactions were not exercised in a browser. HTTP/tests do not substitute for those checks.

Remaining operational limits: crash/failed-cleanup private orphans can require manual inspection; pending deletion cleanup persists in SQLite but must be retried by album ID after a page reload; local creation selections/request IDs do not survive reload; no upload resuming or percentage progress. See README for exact formats/limits and recovery details.


### 2026-11-30 - Password-only owner authentication

Implemented the final requested application feature: `/admin` login/session checking/logout; backend-only salted PBKDF2-HMAC-SHA256 hash (600,000 iterations); random HttpOnly SameSite=Strict cookie sessions with eight-hour absolute expiry; restart/logout revocation; exact-origin checks before every admin mutation; bounded global five-attempts-per-minute throttling; bounded 32-session memory storage; and fail-closed configuration that leaves public browsing available. Secure cookies are the default, with explicit loopback-only HTTP mode. This historical hash setup is superseded by the environment-password update below.

The CMS remains mounted but hidden/inert during reauthentication, retaining open selections and creation IDs without automatic mutation retries. Session checks distinguish connection/configuration errors from signed-out status. Logout failures remain explicit. Public browsing, draft/unreferenced-media filtering, upload processing, durable idempotency receipts, and cleanup retry behavior are preserved. No migrations, dependencies, accounts, external authentication, expanded CMS features, or deployment were added. Existing production/local owner credentials were not requested or configured.

Verification: **35 backend tests run: 34 passed, one Windows symlink-permission skip**. Added coverage for setup/configuration, malformed/chunked login bodies, unauthorized writes doing no parsing/storage work, exact origins including missing/null/duplicate headers, secure/local cookies, session rotation/logout/expiry/restarts, concurrent throttling/recovery, session bounds, and creation idempotency across reauthentication. Existing authenticated CMS tests still cover upload limits/failures/concurrency, cleanup retries, draft privacy, and storage persistence. Two earlier suite runs encountered the previously documented transient Windows `WinError 5` directory-rename failure; uploads returned recoverable 503 responses. Unchanged full reruns passed. This filesystem limitation remains; tests do not silently retry it.

Frontend `npm.cmd run lint` (no warnings) and `npm.cmd run build`, backend `pip check`, whitespace checks, and local documentation-link checks passed. Live HTTP verification used generated JPEGs and a new temporary database/media directory through Vite preview on verified-free ports 49339/49340, with a per-run identity endpoint and owned-process liveness checks before mutations. Verified signed-out rejection, wrong password, login/session/logout, cross-site rejection, duplicate creation, reauthentication, reorder persistence, backend restart invalidation, repeat creation receipt after restart, deletion, and media revocation. All **91 existing storage-file SHA-256 hashes were unchanged**; all verification servers were stopped and temporary content removed.

Browser acceptance remains **unverified**: both the browser tool and documented Windows Computer Use fallback failed with a missing native-pipe connection error. Keyboard-only login/logout, focus, refresh in-browser, expiry while editing, downtime/retry UI, direct navigation, empty-gallery rendering, desktop/phone layout, and authenticated creation/reorder/delete interactions could not be exercised. API tests and live HTTP checks do not substitute for these browser checks.

Remaining limits: one backend process/worker, volatile sessions/throttle, basic global throttling susceptible to active denial of login attempts, HTTPS required outside explicit local mode, in-memory form state lost on reload, and existing retryable filesystem/cleanup limitations. Hosting/operational rollout remains unimplemented. The original broader roadmap is historical, not additional authorized application work.


### Environment-password setup update

Changed at the owner's request: configure the plain password using `GALLERY_OWNER_PASSWORD`, with optional authentication-only loading of Git-ignored `backend/.env`. Process environment values override file values; interpolation is disabled and password whitespace is preserved. Removed the interactive hash helper and hash environment setting. Backend comparison uses fixed-size digests with constant-time comparison; session, expiry, origin, throttle, upload/idempotency, and media protections remain unchanged. A secret-free `backend/.env.example` documents fresh-clone setup. The requested local password was configured only in the ignored file, never in tracked source or frontend configuration. Restart the backend after changes.

Verification: 35 backend tests ran (34 passed, existing Windows symlink-permission test skipped); the actual local configuration authenticated against an application using disposable storage. Environment/file precedence, blank/missing configuration, literal values, and single-character passwords are covered. Dependency, whitespace, and documentation-link checks passed. No frontend code or persistent gallery storage changed in this update; browser checks were not repeated.

### 2026-11-30 - Docker/Coolify configuration

Added two production images, Nginx SPA/API proxy, one-worker FastAPI, persistent server `/data` volume, an explicit isolated local override, allowlisted build context, safe copy/launcher tooling, and a repeatable container smoke script. See [operations and exact commands](deploy/README.md). Runtime passwords stay outside builds. Coolify is prepared for `https://photo.sidro.space` with an empty initial gallery; nothing was published.

Prepared a separate copy of all 6 current albums / 30 photos / 90 variants. All 91 original storage-file hashes remain unchanged. Existing credentials were not edited. Passed frontend lint/build, pip compatibility, 38 backend tests (37 passed, one existing Windows symlink skip), both Compose validations, password serialization/port-isolation checks, helper syntax checks, documentation links, and whitespace. Isolated application-level checks confirmed empty startup and HTTPS Secure-cookie/origin settings.

**Container acceptance is blocked:** Docker Desktop's WSL engine reports `HCS_E_HYPERV_NOT_INSTALLED` / unavailable virtualization. The actual Compose build failed with engine HTTP 500. Linux builds, image audit, Nginx runtime, local HTTP/browser checks at port 8080, runtime password transport, and container persistence remain unverified. The prepared smoke script must be run after the host issue is fixed. Live Coolify/DNS/TLS/upload/redeployment/restore checks are separately pending and require an authorized deployment. This is configuration implementation, not a verified launch.
