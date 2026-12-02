#!/usr/bin/env python3
"""Publish release artifacts to OpenForge (Tuleap) File Release System (FRS) via REST + TUS."""

from __future__ import annotations

import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

BASE_URL = os.environ.get("OPENFORGE_BASE_URL", "https://openforge.gov.in").rstrip("/")
CHUNK_SIZE = 8 * 1024 * 1024  # 8 MiB


def request_json(
    method: str,
    path: str,
    token: str,
    payload: dict | None = None,
) -> tuple[int, dict | list | None]:
    url = path if path.startswith("http") else f"{BASE_URL}{path}"
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    headers = {
        "X-Auth-AccessKey": token,
        "Accept": "application/json",
    }
    if data is not None:
        headers["Content-Type"] = "application/json"

    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            body = resp.read().decode("utf-8")
            return resp.status, (json.loads(body) if body else None)
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"{method} {url} failed ({exc.code}): {body}") from exc


def list_paginated(path: str, token: str) -> list[dict]:
    items: list[dict] = []
    offset = 0
    limit = 50
    while True:
        sep = "&" if "?" in path else "?"
        _, page = request_json("GET", f"{path}{sep}limit={limit}&offset={offset}", token)
        if not isinstance(page, list) or not page:
            break
        items.extend(page)
        if len(page) < limit:
            break
        offset += limit
    return items


def list_releases(package_id: int, token: str) -> list[dict]:
    items: list[dict] = []
    offset = 0
    limit = 50
    while True:
        _, data = request_json(
            "GET",
            f"/api/frs_packages/{package_id}/releases?limit={limit}&offset={offset}",
            token,
        )
        page = data.get("releases", []) if isinstance(data, dict) else []
        if not isinstance(page, list) or not page:
            break
        items.extend(page)
        if len(page) < limit:
            break
        offset += limit
    return items


def find_or_create_package(project_id: int, label: str, token: str) -> dict:
    for pkg in list_paginated(f"/api/projects/{project_id}/frs_packages", token):
        if pkg.get("label") == label:
            return pkg

    try:
        _, created = request_json(
            "POST",
            "/api/frs_packages",
            token,
            {"project_id": project_id, "label": label},
        )
        assert isinstance(created, dict)
        return created
    except RuntimeError:
        # Handle concurrent creation by another workflow job.
        for pkg in list_paginated(f"/api/projects/{project_id}/frs_packages", token):
            if pkg.get("label") == label:
                return pkg
        raise


def find_or_create_release(
    package_id: int,
    release_name: str,
    release_note: str,
    token: str,
) -> dict:
    for rel in list_releases(package_id, token):
        if rel.get("name") == release_name:
            return rel

    try:
        _, created = request_json(
            "POST",
            "/api/frs_release",
            token,
            {
                "package_id": package_id,
                "name": release_name,
                "release_note": release_note,
                "status": "active",
            },
        )
        assert isinstance(created, dict)
        return created
    except RuntimeError:
        for rel in list_releases(package_id, token):
            if rel.get("name") == release_name:
                return rel
        raise


def tus_upload(upload_href: str, file_path: Path, token: str) -> None:
    url = urllib.parse.urljoin(f"{BASE_URL}/", upload_href.lstrip("/"))
    total_size = file_path.stat().st_size
    offset = 0

    with file_path.open("rb") as fh:
        while offset < total_size or total_size == 0:
            chunk = fh.read(CHUNK_SIZE)
            headers = {
                "X-Auth-AccessKey": token,
                "Tus-Resumable": "1.0.0",
                "Upload-Offset": str(offset),
                "Content-Type": "application/offset+octet-stream",
                "Content-Length": str(len(chunk)),
            }
            req = urllib.request.Request(url, data=chunk, headers=headers, method="PATCH")
            try:
                with urllib.request.urlopen(req, timeout=300) as resp:
                    if resp.status not in (200, 204):
                        raise RuntimeError(f"TUS PATCH {url} returned HTTP {resp.status}")
            except urllib.error.HTTPError as exc:
                body = exc.read().decode("utf-8", errors="replace")
                raise RuntimeError(f"TUS PATCH {url} failed ({exc.code}): {body}") from exc

            offset += len(chunk)
            if total_size == 0:
                break


def upload_file(release_id: int, file_path: Path, existing_files: dict[str, dict], token: str) -> None:
    size = file_path.stat().st_size
    existing = existing_files.get(file_path.name)
    if existing is not None:
        if existing.get("file_size") == size:
            print(f"Skipping {file_path.name}: already present in OpenForge release {release_id}")
            return
        if existing.get("id"):
            print(f"Replacing incomplete/stale {file_path.name} in OpenForge release {release_id}...")
            request_json("DELETE", f"/api/frs_files/{existing['id']}", token)

    print(f"Uploading {file_path.name} ({size} bytes) to OpenForge release {release_id}...")
    _, created = request_json(
        "POST",
        "/api/frs_files",
        token,
        {"release_id": release_id, "name": file_path.name, "file_size": size},
    )
    if not isinstance(created, dict) or not created.get("upload_href"):
        raise RuntimeError(f"Unexpected /api/frs_files response for {file_path.name}: {created}")

    tus_upload(created["upload_href"], file_path, token)
    existing_files[file_path.name] = {"name": file_path.name, "file_size": size}
    print(f"Uploaded {file_path.name}")


def resolve_workspace_files(argv: list[str]) -> list[Path]:
    workspace_root = Path.cwd().resolve()
    resolved: list[Path] = []
    for raw in argv:
        candidate = (workspace_root / raw).resolve()
        if not candidate.is_relative_to(workspace_root):
            raise ValueError(f"Refusing path outside workspace: {raw}")
        if not candidate.is_file():
            raise FileNotFoundError(f"Release artifact not found: {raw}")
        resolved.append(candidate)
    return resolved


def main(argv: list[str]) -> int:
    token = os.environ.get("OPENFORGE_ACCESS_KEY", "").strip()
    if not token:
        print("OPENFORGE_ACCESS_KEY is not set; skipping OpenForge FRS upload.")
        return 0

    project_id = int(os.environ["OPENFORGE_PROJECT_ID"])
    package_name = os.environ["OPENFORGE_PACKAGE_NAME"]
    release_tag = os.environ["RELEASE_TAG"]
    release_note = os.environ.get("RELEASE_NOTES", f"Automated release {release_tag} from GitHub.")

    files = resolve_workspace_files(argv)
    if not files:
        raise RuntimeError("No release files provided to upload.")

    pkg = find_or_create_package(project_id, package_name, token)
    rel = find_or_create_release(int(pkg["id"]), release_tag, release_note, token)
    release_id = int(rel["id"])

    _, rel_detail = request_json("GET", f"/api/frs_release/{release_id}", token)
    existing_files = {
        f["name"]: f
        for f in (rel_detail.get("files", []) if isinstance(rel_detail, dict) else [])
        if isinstance(f, dict) and f.get("name")
    }

    for file_path in files:
        upload_file(release_id, file_path, existing_files, token)

    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
