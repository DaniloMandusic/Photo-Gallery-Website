"""Prepare isolated storage and run local Compose without dotenv reinterpretation."""
import argparse
from contextlib import closing
import hashlib
import json
import os
from pathlib import Path
import shutil
import sqlite3
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from backend.app.auth import AuthConfig  # noqa: E402
from backend.app.storage import Storage  # noqa: E402


def hashes(root: Path) -> dict[str, str]:
    result = {}
    for path in sorted(root.rglob("*")):
        if path.is_symlink():
            raise ValueError("Storage must not contain symlinks")
        if path.is_file():
            with path.open("rb") as stream:
                result[path.relative_to(root).as_posix()] = hashlib.file_digest(stream, "sha256").hexdigest()
    return result


def prepare(destination: Path, source: Storage | None) -> None:
    destination = destination.resolve()
    if source is not None:
        media = source.media.resolve()
        if (destination.is_relative_to(media) or media.is_relative_to(destination)
                or source.database.resolve().is_relative_to(destination)):
            raise ValueError("Source and destination storage must not overlap")
    # Never merge, overwrite, or automatically remove a previous test collection.
    destination.mkdir(parents=True, exist_ok=False)
    if source is None:
        (destination / "media").mkdir()
        return
    if not source.database.is_file() or not source.media.is_dir():
        raise ValueError("Source database/media are missing")
    for suffix in ("-wal", "-journal"):
        sidecar = Path(str(source.database) + suffix)
        if sidecar.exists() and sidecar.stat().st_size:
            raise ValueError("Source has a WAL/journal; stop it cleanly before copying")
    before = {"database": hashlib.sha256(source.database.read_bytes()).hexdigest(),
              "media": hashes(source.media)}
    shutil.copy2(source.database, destination / "gallery.sqlite3")
    shutil.copytree(source.media, destination / "media")
    after = {"database": hashlib.sha256(source.database.read_bytes()).hexdigest(),
             "media": hashes(source.media)}
    copied = {"database": hashlib.sha256((destination / "gallery.sqlite3").read_bytes()).hexdigest(),
              "media": hashes(destination / "media")}
    if before != after or before != copied:
        raise RuntimeError("Source changed during copy. Do not use this destination; retry after stopping writers.")
    with closing(sqlite3.connect(destination / "gallery.sqlite3")) as db:
        if db.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
            raise RuntimeError("Copied database failed integrity check")
    (destination.parent / (destination.name + "-source-hashes.json")).write_text(
        json.dumps(before, indent=2), encoding="utf-8"
    )


def compose_args(project: str) -> list[str]:
    return ["docker", "compose", "--env-file", str(ROOT / "deploy/compose.env.example"),
            "--project-name", project, "-f", str(ROOT / "compose.yaml"),
            "-f", str(ROOT / "compose.local.yaml")]


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--directory", default="gallery")
    parser.add_argument("--project", default="gallery-local")
    commands = parser.add_subparsers(dest="command", required=True)
    copy = commands.add_parser("prepare")
    choice = copy.add_mutually_exclusive_group(required=True)
    choice.add_argument("--source-stopped", action="store_true",
                        help="Confirm all source writers are stopped throughout the copy")
    choice.add_argument("--empty", action="store_true")
    run = commands.add_parser("compose")
    run.add_argument("arguments", nargs=argparse.REMAINDER)
    args = parser.parse_args()
    base = (ROOT / ".local/docker").resolve()
    destination = (base / args.directory).resolve()
    if destination == base or not destination.is_relative_to(base):
        parser.error("Directory must be beneath .local/docker")
    if args.command == "prepare":
        prepare(destination, None if args.empty else Storage.from_environment())
        print("Prepared isolated storage:", destination)
    else:
        if not destination.is_dir():
            parser.error("Prepare storage first")
        password = AuthConfig.from_environment().password
        if not password:
            parser.error("Set GALLERY_OWNER_PASSWORD or backend/.env first")
        env = {**os.environ, "GALLERY_OWNER_PASSWORD": password,
               "GALLERY_LOCAL_STORAGE": destination.as_posix()}
        # Substituted process values are not parsed as a second dotenv document.
        # Never print resolved Compose config, which contains the password.
        if "config" in args.arguments and not any(x in args.arguments for x in ("-q", "--quiet")):
            parser.error("Use config --quiet to avoid displaying credentials")
        sys.exit(subprocess.call(compose_args(args.project) + args.arguments, cwd=ROOT, env=env))


if __name__ == "__main__":
    main()
