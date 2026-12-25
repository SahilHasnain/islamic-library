#!/usr/bin/env python3
"""Resume the WebP migration until the whole catalog is converted.

Designed to be safe to run repeatedly (e.g. from a scheduled task): it takes an
exclusive lock, works out which books still have PNG volumes, converts exactly
those, then exits. When nothing is left it removes the scheduled task that calls
it (if `--unregister-task` is passed) so it stops running forever.

Usage:
  python scripts/resume-webp-migration.py
  python scripts/resume-webp-migration.py --unregister-task
"""

from __future__ import annotations

import argparse
import ctypes
import importlib.util
import os
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
MIGRATE_SCRIPT = Path(__file__).with_name("migrate-images-to-webp.py")
LOCK_PATH = REPO_ROOT / "webp-migration.lock"
TASK_NAME = "IslamicLibraryWebpResume"
PROCESS_QUERY_LIMITED_INFORMATION = 0x1000


def pid_alive(pid: int) -> bool:
    handle = ctypes.windll.kernel32.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, False, pid)
    if not handle:
        return False
    ctypes.windll.kernel32.CloseHandle(handle)
    return True


def acquire_lock() -> bool:
    for _ in range(2):
        try:
            fd = os.open(LOCK_PATH, os.O_CREAT | os.O_EXCL | os.O_WRONLY)
        except FileExistsError:
            try:
                pid = int(LOCK_PATH.read_text(encoding="utf-8").strip() or 0)
            except (OSError, ValueError):
                pid = 0
            if pid and pid_alive(pid):
                print(f"another resume run is active (pid {pid}); exiting")
                return False
            # Stale lock from a crash/reboot.
            LOCK_PATH.unlink(missing_ok=True)
            continue
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            handle.write(str(os.getpid()))
        return True
    return False


def release_lock() -> None:
    try:
        if LOCK_PATH.read_text(encoding="utf-8").strip() == str(os.getpid()):
            LOCK_PATH.unlink(missing_ok=True)
    except OSError:
        pass


def load_migration():
    spec = importlib.util.spec_from_file_location("webp_migration", MIGRATE_SCRIPT)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def pending_books(mig) -> list[str]:
    catalog = mig.get_json(
        f"{mig.ENDPOINT}/storage/buckets/{mig.BUCKET_ID}/files/{mig.CATALOG_FILE_ID}/download"
    )
    books = [book for book in catalog.get("books") or [] if book.get("metadataUrl")]

    def is_pending(book: dict) -> bool:
        try:
            metadata = mig.get_json(book["metadataUrl"])
            for language in metadata.get("languages", []):
                for volume in language.get("volumes", []):
                    if not volume.get("manifestUrl"):
                        continue
                    manifest = mig.get_json(volume["manifestUrl"])
                    if manifest.get("extension") != "webp":
                        return True
        except Exception as error:  # be conservative: retry this book later
            print(f"  check failed for {book.get('id')} ({error}); treating as pending")
            return True
        return False

    with ThreadPoolExecutor(max_workers=8) as pool:
        flags = list(pool.map(is_pending, books))
    return [book["id"] for book, flag in zip(books, flags) if flag]


def unregister_task() -> None:
    try:
        subprocess.run(
            ["schtasks", "/Delete", "/TN", TASK_NAME, "/F"],
            capture_output=True,
            text=True,
            timeout=60,
        )
        print(f"unregistered scheduled task {TASK_NAME}")
    except Exception as error:
        print(f"could not unregister task {TASK_NAME}: {error}")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--unregister-task", action="store_true")
    args = parser.parse_args()

    if not acquire_lock():
        return 0

    try:
        mig = load_migration()
        pending = pending_books(mig)
        if not pending:
            print("catalog fully WebP; nothing to do")
            if args.unregister_task:
                unregister_task()
            return 0

        print(f"resuming migration for {len(pending)} book(s): {' '.join(pending)}", flush=True)
        command = [sys.executable, "-u", str(MIGRATE_SCRIPT), "--delete-png"]
        for slug in pending:
            command.extend(["--book", slug])
        return subprocess.run(command).returncode
    finally:
        release_lock()


if __name__ == "__main__":
    sys.exit(main())
