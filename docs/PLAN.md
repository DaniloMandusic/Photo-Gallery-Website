# Photo Gallery implementation plan

## Product goal

A photography portfolio with an owner-only CMS. The current scope includes public browsing, password-only owner access, mixed JPEG and video link ordering during album creation, album ordering and confirmed deletion. The separately authorized Docker/Coolify milestone prepares deployment configuration and isolated local testing; live publishing is excluded. Existing-album editing, saved drafts, publication controls, site settings, and broader CMS work remain excluded.

## Current status

Domain update (2026-12-19): the owner reports the app running at `https://mihajlo.photos` with admin login failing. Updated the production Compose allowed origin from `https://photo.sidro.space` to `https://mihajlo.photos` and added migration/troubleshooting steps in deployment operations. Redeployment and live login verification remain pending; the status below records the earlier implementation milestone.

- Complete: React/TypeScript/Vite scaffold and placeholder homepage.
- Complete: FastAPI health endpoint; SQLite-backed published album and guarded media endpoints replace the sample endpoint.
- Complete: dependency files, Git ignore rules, setup documentation, and project guidance.
- Implemented: responsive gallery with first-photo covers, album-local fullscreen navigation, a horizontally scrollable filmstrip for the whole album, and image loading/failure/empty states.
- Homepage covers zoom 3% within their frame and darken 15% on hover or keyboard focus. Reduced motion keeps only the instant darkening effect.
- Implemented: frontend API connection, local SQLite metadata, persistent backend-managed JPEGs, versioned schema initialization, one-time sample importer, read-only published-content filtering, and gallery loading/error/Retry states.
- Implemented: minimal local `/admin` with mixed-media creation, creation-only item ordering, immediate album ordering, and confirmed deletion. Every CMS write now requires an authenticated owner session and an allowed request origin.
- Implemented: password-only owner login, session checking, logout, backend authorization, expiry, origin protection, and bounded login throttling.
- Implemented configuration: two production Docker images, Nginx API/SPA routing, one-worker FastAPI, persistent SQLite/media volume, isolated local-copy helper and local Compose override. See [deployment operations](../deploy/README.md).
- Not implemented/outside requested scope: existing-album editing, saved drafts/publication controls, site settings, automatic backups, or live publishing.
- Current milestone: mixed-media album creation and viewing implemented locally on 2026-12-30. Vimeo playback remains unverified.
- Deployment milestone: Docker/Coolify configuration prepared; local container acceptance blocked by WSL virtualization failure. Application/Compose/source-copy checks are recorded below. No successful Linux build or live deployment is claimed. See [feature plan](../plans/docker-coolify-plan.md).

### 2026-12-30 - Mixed-media albums

The first photo in display order supplies the 3:2 homepage and admin cover. The fullscreen viewer starts at item one on every opening, including a leading video. This supersedes the earlier photo-only opening rule. The existing one-row filmstrip includes every item with five visible slots and local video tiles. Only the selected video contacts YouTube or Vimeo. Playback is user-initiated, with a separate provider link if embedding fails.

During creation, choose 1–30 JPEGs and up to 20 public HTTPS video links (YouTube watch, youtu.be or numeric Vimeo, 512 characters each). Replacing photos preserves video order and appends the replacement JPEGs. Existing photo limits and immediate publication remain. No video hosting, arbitrary HTML, playlist support, saved-album editing or deployment. See [owner workflow and API](../README.md#minimal-local-cms) for accepted forms and limits.

Migration 003 adds cascading video rows sharing the photo position sequence. The optional 16 KiB multipart `items` JSON array orders upload indexes and video URLs. Only validated provider IDs are saved. Creation receipts include mixed order and canonical identities while preserving photo-only fingerprints. Published albums return typed `items` plus the legacy `photos` projection.

The final backend suite passed 40 tests with one Windows symlink-permission skip. Covered upgrade, legacy and mixed retries, rejected manifests and links, authorization, rollback, restart, privacy and deletion. Frontend lint and production build, dependency and whitespace checks passed. Earlier runs encountered intermittent Windows access denial during staging rename. Retry succeeded in the browser.

Headless Edge at 1366×800 and 375×800 used generated JPEGs, disposable storage and dedicated loopback ports. Created and reopened the three planned orders, a single photo and a seven-item album. Checked cover movement, replacement, video removal, reauthentication, uncertain retry without duplicates, local covers, filmstrip scrolling, wraparound, keyboard focus, scroll restoration, blocked embeds, fallback URLs, failed images and player removal. Empty and Retry states passed at desktop width. YouTube played at both widths and Tab/Shift+Tab traversed its controls. A controlled cross-origin player also verified keyboard isolation. Vimeo returned a rights error and a connection restriction on two different examples. Actual Vimeo playback and stopping remain unverified. No physical mobile device or live deployment was tested.

## Historical broader MVP scope (superseded)

The following original roadmap is retained for context, not as remaining authorized application work. The narrowed final scope above takes precedence.

Public website:
- Responsive portfolio with album/project galleries and a keyboard-accessible fullscreen image viewer.
- About and contact information.
- Published content only.

Owner CMS:
- One owner account with login and logout.
- Create and edit albums and reorder albums and photos. The first photo is always the cover.
- Upload multiple photos with progress and understandable, retryable failures.
- Edit captions and alternative text.
- Preview drafts, publish, unpublish, and confirm deletions.
- Edit basic site details and contact links.

Postponed: multiple owner roles, visitor accounts, comments, payments, client proofing, and video hosting.

## Decisions and open questions

Confirmed:
- React, TypeScript, Vite, plain CSS, and FastAPI in one repository.
- Store image files separately from database metadata.
- Retain backend draft/media privacy. Owner authorization is implemented for all CMS mutations; authentication does not grant access to draft/unreferenced media.
- Local storage decision (2026-11-27): SQLite via Python's standard library stores metadata; ordinary files under `backend/storage/media` store JPEG variants. Numbered SQL migrations use `PRAGMA user_version`. Environment variables can override the persistent local database/media paths. This supersedes frontend JSON and public album image storage; both servers are now required.
- Local content maintenance now uses `/admin` for creation/deletion/album ordering. Initial sample import remains explicit and never resets content on startup or rerun. Password-only authentication is implemented; Docker/Coolify configuration is prepared, with live hosting still pending.
- Deployment decision (2026-11-30): Nginx production SPA/API proxy plus exactly one FastAPI worker/replica, no reload; persistent SQLite and photos together under `/data` in a named server volume. Coolify terminates HTTPS at `photo.sidro.space`. First server storage is empty. Local port 8080 uses a separate copied bind directory and loopback-only HTTP auth. Runtime credentials and all local collection files are excluded from builds. See [operations](../deploy/README.md).
- Album browsing decision (2026-11-26): show one cover per series on the homepage. The first ordered photo is the cover and the opening image; viewer navigation stays within that album. Nearby thumbnails appear vertically on desktop and horizontally at 600px and below. This is implemented for static samples; browser acceptance remains pending.
- Filmstrip decision (2026-12-30) supersedes the nearby-thumbnail window and desktop side column. Every screen shows one row below the uncropped photo and above the toolbar. It contains every album photo once in order, with room for five at a time. Scrolling leaves the selection unchanged. Navigation reveals the selected thumbnail and preserves focus on controls outside the row.

Proposed starting point:
- The local demo opens directly to album covers and a series viewer. Production content and routing remain future scope.
- An owner-only /admin area in the existing frontend.

Still to decide:
- Verify production persistence and manual backup/restore operations; storage design is decided above.
- Owner access is decided: backend-only GALLERY_OWNER_PASSWORD, optional Git-ignored backend/.env setup, opaque HttpOnly cookie sessions, eight-hour absolute expiry, memory state in one process, restart invalidation, and environment-password change/restart recovery. No accounts or external auth services.
- Future hosted image storage and additional upload formats; local JPEG processing and limits are implemented (see README).
- Authorized live rollout and tested server backup/restore; Docker/Coolify routing and manual backup precautions are prepared.
- Search indexing and per-album social-sharing previews, including whether prerendering or server rendering is needed.

Record decisions here as they are made; do not treat proposals as implemented features.

## Historical milestones and acceptance criteria

These broader milestones are not the current implementation queue. Authentication completes the narrowed application scope; broader features and launch remain excluded.

### 1. Connect frontend and backend

Implemented 2026-11-27; live proxy and frontend lint/build verified. Interactive browser acceptance remains pending.

- Configure Vite to forward /api requests to FastAPI in development.
- Display the published persisted albums from /api/albums in React.
- Handle loading, success, empty, and error states, with retry on failure.
- Verify the connection in the browser and pass frontend lint/build checks.

### 2. Define content and persistence

Local album/photo/variant persistence implemented 2026-11-27. Site settings, additional descriptive fields, and production operations remain future work; this broader milestone is not fully complete.

- Choose database and migration tooling, and document the decisions.
- Model albums (title, slug, description, order, publication status), photos (storage reference, dimensions, alt text, caption, order, album), and site settings. Derive the cover from the first ordered photo.
- Add migrations and meaningful API tests.
- Ensure data survives a backend restart and public endpoints exclude drafts.
- All CMS writes are now protected; the previous local-only unauthenticated exception is superseded.

### 3. Owner access and initial CMS

Password-only access is implemented (2026-11-30). Account management and draft editing from the original milestone are excluded.

- Choose and implement authentication, account setup, and recovery.
- Provide login, logout, and an owner-only admin area.
- Allow the owner to create and edit draft albums.
- Test that unauthenticated requests cannot modify content or retrieve drafts.

### 4. Upload and publish one complete album

- Choose image storage and implement validated multi-photo uploads.
- Generate appropriately sized display images and thumbnails.
- Show upload progress and allow failed uploads to be retried without duplicate successful uploads.
- Add photo ordering and publication controls; moving a photo first sets the cover.
- Verify that the owner can sign in, create an album, upload three photos, and publish it to a basic public album page.
- Verify that drafts remain private, including requests to image URLs.

### 5. Complete CMS editing

- Add album ordering, photo captions/alt text, draft preview, unpublishing, and confirmed deletion.
- Add editing for basic site information and contact links.
- Ensure edits and ordering persist after refresh.
- Ensure unpublishing also removes public access to associated media according to the chosen storage/cache design.

### 6. Build and polish the public gallery

- Confirm wireframes, then build the homepage, album pages, and about/contact content.
- Add a fullscreen viewer with keyboard navigation and appropriate focus handling.
- Use responsive image sizes, reserved image dimensions, and lazy loading where appropriate.
- Check mobile layouts, accessibility, and loading/empty/error states with real photos.

### 7. Prepare for launch

- Configure hosting, HTTPS, production API routing, and persistent image storage.
- Implement the agreed search/social-preview approach.
- Verify authentication, upload limits, and draft privacy in production configuration.
- Check mobile performance and the complete owner workflow.
- Back up both the database and images, and demonstrate a restore.
- Verify content survives deployment and document operation/recovery steps.

## Progress updates

### 2026-12-30 - Public fullscreen filmstrip

The viewer uses native horizontal scrolling and snap alignment. The first five thumbnails load eagerly and the rest use browser lazy loading. Only the selected photo uses its large variant. The homepage, CMS, backend, media and project dependencies are unchanged.

Frontend lint and production build passed. Local headless Edge checks passed for portrait and landscape photos at 1440×900, 768×1024, 375×812, 667×320 and 568×320. Checked five complete thumbnails where available, photo and toolbar visibility, ordered buttons, selection and count, wheel scrolling, emulated touch swipe and tap, wraparound with buttons and arrows, keyboard focus, Enter/Space, Tab containment, Escape/Close, focus and scroll restoration, and reopening at photo one.

Used published local albums of four, five and six photos plus browser-only responses for one and 30 photos. Verified disabled single-photo navigation, all 30 Tab stops, cover-only homepage requests, no adjacent large-image requests, delayed and failed thumbnail and viewer images, continued navigation, empty gallery and Retry after an album request failure. Physical touch devices, other browser engines and production were not tested.

### 2026-11-27 - Fixed Windows media permissions

Investigated live media 404s: the importer had staged files in an owner-only TemporaryDirectory, and renamed album files retained ACLs readable by the importing sandbox account but inaccessible to the user's backend account. Restored inherited permissions only on the imported albums directory and its children. Changed staging to an ordinary uniquely named directory inheriting the configured media root's permissions, preserving copy/hash checks and cleanup. Added a Windows ACL regression test. Backend verification: 13 tests passed, one existing symlink test skipped; all 45 media requests returned HTTP 200 from the user's running FastAPI server and Vite proxy. No frontend changes or content reimport were needed.

### 2026-11-27 - Local storage and read-only gallery API

Implemented SQLite albums/photos/variants with explicit order, publication state, foreign keys, versioned SQL migrations, and configurable persistent paths. Imported the existing 3 albums, 15 photos, and 45 JPEG variants with byte-for-byte verification, then removed only the verified frontend copies. Retained ignored JSON as historical import input. Runtime types, migrations, importer, and tests are in source locations that are not ignored.

React now fetches FastAPI albums with abort-safe loading, empty, failure, and Retry states. Development and preview proxy `/api`, including media. Gallery/viewer CSS and navigation code remain unchanged. Public reads exclude unpublished albums, and media routes require a referenced variant of a published album with safe path resolution; no blanket static mount or HTTP writes exist. Fresh requests use no-store caching. Content changes need a page reload, not a frontend rebuild.

Verification: 9 backend tests passed and one OS symlink-creation test skipped. Covered import reruns/failures, migrations, constraints, ordering/dimensions, exact media bytes, published filtering, missing files, traversal, read-only behavior, backend errors, and persistence/manual title/order/media changes across fresh application instances. Frontend lint/build and pip compatibility passed. All 45 real JPEG dimensions and pre-removal SHA-256 hashes matched. Live Vite proxy returned all 3 albums and 45 JPEGs; rebuilt output contains no migrated album images.

Both browser automation entry points failed with an unavailable native pipe. Desktop/phone appearance, interactive viewer/keyboard/focus/scroll behavior, request timing/cache-disabled loading patterns, delayed gallery loading, downtime/Retry, and missing-image recovery remain browser acceptance work. See README for actual commands and maintenance/backup guidance. Authentication, uploads, CMS, hosting, site settings, and launch remain unimplemented.

### 2026-11-26 - Album sample data prepared

Prepared three static sample albums (15 photos) with 240px thumbnails, 960px previews, and 1920px viewer JPEGs (maximum long edges, no upscaling). Source images remain untouched. Generated variants normalize orientation and omit source metadata. Typed album data records IDs, alt text, ordered photos, and each variant's URL and dimensions. A reproducible Windows script and source selection manifest live in `scripts/`.

This preparation preceded the album gallery implementation recorded below. The UI now consumes these albums; browser acceptance checks remain outstanding. Verification: 45 image files checked for references, dimensions, limits, and orientation metadata; thumbnail contact sheet inspected; frontend lint/build passed. See README.md for regeneration and loading guidance.

When a milestone is completed, update its status and record verification results and any unresolved limitations here. Keep README.md aligned with the actual setup and available commands.

### 2026-11-25 — Local frontend gallery demo

Implemented the ordered typed photo array, proportion-preserving three/two/one-column grid, compact neutral header, and fullscreen viewer. The viewer uses a native modal dialog, explicit Tab cycling, Left/Right navigation with wrapping, Escape/Close, focus return, and background scroll restoration. Images reserve intrinsic space, load eagerly for the first three entries and lazily thereafter, and provide load-error text. An empty array has a dedicated message. No animations or dependencies were added; the backend remains unchanged.

Verification: `npm.cmd run lint` and `npm.cmd run build` passed after correcting a source encoding issue. All eight packaged JPEGs match the supplied assets. Browser access failed because the computer-use native pipe is unavailable. Desktop/375px mobile rendering, touch, keyboard/focus/scroll behavior, and runtime empty/broken-image/loading checks remain unverified. API milestone 1 remains deferred; this demo does not complete the production gallery milestone 6.

### 2026-11-25 - Landscape portfolio refinement

Per user direction, the local demo now uses a black background, light typography, two columns (one on phones), and consistent 3:2 landscape frames. Images fit without cropping or distortion. Existing horizontal photos lead the static array. Fullscreen viewing retains original proportions. Lint/build passed; browser rendering remains unverified. This supersedes the initial white, variable-height grid design.

Header update (2026-11-25): the portfolio header and browser title now use Mihajlo Mandušić. Right-aligned contact links open the supplied Instagram profile and a new email to mixoidm@gmail.com; links wrap on small screens and include visible keyboard focus. Frontend lint/build passed; browser rendering remains unverified.

### 2026-11-26 - Filled gallery tiles

Gallery previews now use centered cover cropping to fill the existing 3:2 landscape tiles without empty borders. This supersedes the previous contained-thumbnail treatment. Fullscreen images remain contained and uncropped; original image files are unchanged. Frontend lint/build passed; visual browser verification was not performed.

Header alignment (2026-11-26): centered the name independently of the right-aligned contact links. On phones, the centered name occupies its own row above the links. Lint/build passed; browser rendering not verified.

Header typography (2026-11-26): enlarged the centered name to a responsive 32-56px size with a modern system sans-serif stack, semibold weight, and tighter letter spacing. No font download is required. Lint/build passed; visual browser verification remains pending.

Header typography refinement (2026-11-26): replaced the semibold sans-serif name with a regular-weight Baskerville/Palatino serif stack and more relaxed letter spacing for a lighter, editorial appearance. Responsive size and centering are retained. Uses installed fonts with Georgia fallback. Lint/build passed; visual browser verification remains pending.

Contact icons (2026-11-26): replaced Instagram and Mail text with lightweight inline SVG icons. Existing destinations are retained, including the mailto link. Links have accessible names, hover titles, visible keyboard focus, and 44px click targets. No dependencies added. Lint/build passed; browser appearance not verified.

Gallery columns (2026-11-26): restored three photos per row on desktop, with two columns at 1000px and below and one at 600px and below. The first three images load eagerly. Cropped 3:2 tiles are retained. Lint/build passed; browser rendering not verified.

### 2026-11-26 - Album cover gallery and series viewer

Implemented the local frontend milestone: nonempty album covers in array order, first-photo opening on every visit, album-local wrapping controls/arrow keys, and up to five distinct nearby thumbnail buttons with a current marker. The thumbnail window clamps near the ends; keyboard navigation from a thumbnail restores focus to the selected thumbnail. Single-photo navigation is disabled. Covers use preview variants, the selected photograph uses its viewer variant, and the strip uses thumbnails. No adjacent full-size preloading, backend changes, dependencies, asset regeneration, or ignore-rule changes were introduced.

Verification: frontend lint/build and diff whitespace checks passed. All 45 JPEG references, dimensions, size limits, and production copies were checked. Server-render assertions passed for ordered cover-only markup, no mounted viewer on the homepage, no albums, all-empty albums, mixed empty/nonempty albums, and one-/two-photo album covers. Fixtures were changed only in memory. Browser automation failed with a native-pipe connection error, so interaction, focus/scroll, desktop/tablet/375px/short-landscape appearance, throttled/cache-disabled network behavior, rapid navigation, browser console, and invalid-image recovery remain unverified. See the feature plan for the full browser checklist. This does not complete the production public gallery or CMS.

Additional restart verification (2026-11-27): after stopping and starting the actual backend process, all album metadata/order matched the import input and all 45 HTTP image responses matched persistent files byte-for-byte through Vite. Documentation local links resolve. The obsolete ignored frontend/src/data/albums.ts module was removed, and lint/build passed again without it. Temporary verification servers were stopped.

Type validation refinement (2026-11-27): added backend parameter/return annotations and replaced importer manual type checks with strict Pydantic sample models. Duplicate IDs and filesystem checks remain explicit. Python annotations alone do not enforce runtime types. Verified 12 backend tests passed, with the existing Windows symlink test skipped; new cases cover wrong types, missing fields, empty collections, invalid dimensions, and duplicate IDs. No frontend or storage migration changes were needed.


### 2026-11-27 ? Minimal local CMS verification

Implemented `/admin`, complete immediate JPEG album creation with creation-only photo ordering, confirmed deletion, and immediate album moves. The first photo remains cover/opening image. Public gallery component and styles are unchanged. At that historical milestone authentication and hosting were deferred. That authentication deferral is superseded by the 2026-11-30 work below. Existing-album editing, saved drafts, publication controls, captions editing, and broader CMS features remain unimplemented.

Checks: 24 backend tests passed, with one existing Windows symlink-permission test skipped (25 total). Coverage includes real JPEG order/dimensions/orientation/metadata removal, count/byte/pixel/body limits including chunked requests, invalid images, processing/rename/transaction/commit failures, concurrent/repeated creation, deleted receipts, stale/invalid ordering, cleanup failures/retry/isolation, draft/staging privacy, and Windows ACL inheritance. One test run hit a transient Windows access-denied error on directory rename; creation returned a recoverable 503 with no published album, and the full rerun passed. This remains a possible retryable filesystem limitation. `pip check`, frontend lint/build, and whitespace checks passed.

Live HTTP verification used a disposable copy of all 3 existing albums / 15 photos / 45 variants through Vite preview on isolated ports. Verified `/admin` serves, ordered three-photo creation appends immediately, duplicate retry returns the same album, moves persist across a confirmed backend process stop/restart, deletion removes only the test album, and old media URLs return 404. All 45 original media responses remained byte-identical. All 46 original storage file hashes were unchanged during the successful isolated run; verification servers were stopped.

Verification incident: an initial readiness check accepted the already-running backend on port 8000. It added and deleted only the generated test album and shifted existing album positions. Removed its creation receipt and restored the existing album positions to 0/1/2; existing photos and variants were retained. Subsequent verification used separate ports, refused occupied ports, checked process liveness, and confirmed the backend was unreachable before restart. The running backend applied additive migration 002; no content reset or reimport occurred.

Interactive browser acceptance remains blocked: both the browser tool and Windows Computer Use fallback returned a missing native-pipe connection error. Desktop/phone layout, selection/reordering controls, confirmation cancellation, keyboard/focus/scroll behavior, viewer navigation and first-photo reopening, and loading/error/retry interactions were not exercised in a browser. HTTP/tests do not substitute for those checks.

Remaining operational limits: crash/failed-cleanup private orphans can require manual inspection; pending deletion cleanup persists in SQLite but must be retried by album ID after a page reload; local creation selections/request IDs do not survive reload; no upload resuming or percentage progress. See README for exact formats/limits and recovery details.


### 2026-11-30 - Password-only owner authentication

Implemented the final requested application feature: `/admin` login/session checking/logout; backend-only salted PBKDF2-HMAC-SHA256 hash (600,000 iterations); random HttpOnly SameSite=Strict cookie sessions with eight-hour absolute expiry; restart/logout revocation; exact-origin checks before every admin mutation; bounded global five-attempts-per-minute throttling; bounded 32-session memory storage; and fail-closed configuration that leaves public browsing available. Secure cookies are the default, with explicit loopback-only HTTP mode. See README for environment variables, interactive setup, and hash replacement/restart recovery.

The CMS remains mounted but hidden/inert during reauthentication, retaining open selections and creation IDs without automatic mutation retries. Session checks distinguish connection/configuration errors from signed-out status. Logout failures remain explicit. Public browsing, draft/unreferenced-media filtering, upload processing, durable idempotency receipts, and cleanup retry behavior are preserved. No migrations, dependencies, accounts, external authentication, expanded CMS features, or deployment were added. Existing production/local owner credentials were not requested or configured.

Verification: **35 backend tests run: 34 passed, one Windows symlink-permission skip**. Added coverage for setup/configuration, malformed/chunked login bodies, unauthorized writes doing no parsing/storage work, exact origins including missing/null/duplicate headers, secure/local cookies, session rotation/logout/expiry/restarts, concurrent throttling/recovery, session bounds, and creation idempotency across reauthentication. Existing authenticated CMS tests still cover upload limits/failures/concurrency, cleanup retries, draft privacy, and storage persistence. Two earlier suite runs encountered the previously documented transient Windows `WinError 5` directory-rename failure; uploads returned recoverable 503 responses. Unchanged full reruns passed. This filesystem limitation remains; tests do not silently retry it.

Frontend `npm.cmd run lint` (no warnings) and `npm.cmd run build`, backend `pip check`, whitespace checks, and local documentation-link checks passed. Live HTTP verification used generated JPEGs and a new temporary database/media directory through Vite preview on verified-free ports 49339/49340, with a per-run identity endpoint and owned-process liveness checks before mutations. Verified signed-out rejection, wrong password, login/session/logout, cross-site rejection, duplicate creation, reauthentication, reorder persistence, backend restart invalidation, repeat creation receipt after restart, deletion, and media revocation. All **91 existing storage-file SHA-256 hashes were unchanged**; all verification servers were stopped and temporary content removed.

Browser acceptance remains **unverified**: both the browser tool and documented Windows Computer Use fallback failed with a missing native-pipe connection error. Keyboard-only login/logout, focus, refresh in-browser, expiry while editing, downtime/retry UI, direct navigation, empty-gallery rendering, desktop/phone layout, and authenticated creation/reorder/delete interactions could not be exercised. API tests and live HTTP checks do not substitute for these browser checks.

Remaining limits: one backend process/worker, volatile sessions/throttle, basic global throttling susceptible to active denial of login attempts, HTTPS required outside explicit local mode, in-memory form state lost on reload, and existing retryable filesystem/cleanup limitations. Hosting/operational rollout remains unimplemented. The original broader roadmap is historical, not additional authorized application work.


### Environment-password setup update

Changed at the owner's request: configure the plain password using `GALLERY_OWNER_PASSWORD`, with optional authentication-only loading of Git-ignored `backend/.env`. Process environment values override file values; interpolation is disabled and password whitespace is preserved. Removed the interactive hash helper and hash environment setting. Backend comparison uses fixed-size digests with constant-time comparison; session, expiry, origin, throttle, upload/idempotency, and media protections remain unchanged. A secret-free `backend/.env.example` documents fresh-clone setup. The requested local password was configured only in the ignored file, never in tracked source or frontend configuration. Restart the backend after changes.

Verification: 35 backend tests ran (34 passed, existing Windows symlink-permission test skipped); the actual local configuration authenticated against an application using disposable storage. Environment/file precedence, blank/missing configuration, literal values, and single-character passwords are covered. Dependency, whitespace, and documentation-link checks passed. No frontend code or persistent gallery storage changed in this update; browser checks were not repeated.

### 2026-11-30 - Docker/Coolify preparation

Implemented two production image definitions, Nginx SPA/API proxy, one FastAPI worker/replica, named persistent server storage, loopback-only local Compose override, allowlisted build exclusions, isolated-copy/launcher tooling, deployment copy tests, and a container smoke script. No application feature expansion or live publishing. Full setup, Coolify domain/runtime-secret settings, manual backup/restore precautions, and pending acceptance are in [operations](../deploy/README.md).

Prepared a separate copy of the current 6 albums / 30 photos / 90 variants. All 91 original storage-file SHA-256 hashes remained unchanged; existing credentials were not modified. Verified frontend lint/build, pip compatibility, 38 backend tests (37 passed, existing Windows symlink skip), Compose parsing for both environments, rendered literal-password preservation, no backend host port, helper syntax, documentation links, and whitespace. Fresh-storage and HTTPS cookie/origin checks passed at application level in disposable storage.

Docker Desktop could not start its Linux engine: WSL reported `HCS_E_HYPERV_NOT_INSTALLED` and unavailable virtualization/Virtual Machine Platform. Actual image build failed with engine HTTP 500. Therefore Linux dependencies, image contents, Nginx/localhost:8080 behavior, permissions, runtime secrets, uploads and persistence through containers, and browser checks remain unverified. No host firmware/feature changes were made. The milestone is configuration-complete but acceptance-blocked; run the prepared smoke/checklist after repairing the host. Live Coolify version, DNS/HTTPS, initial empty server gallery, secure login, upload, stop-first redeploy persistence, and restore checks remain pending; no live deployment occurred.
