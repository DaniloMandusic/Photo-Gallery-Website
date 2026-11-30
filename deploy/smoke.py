"""Exercise the local containers on isolated storage; requires a working Docker engine.

Run after local.py prepare. Refuses occupied port 8080 or an existing project.
Leaves test storage for inspection and stops its containers, including on failure.
"""
import hashlib
from io import BytesIO
import json
import os
import re
import socket
import subprocess
import sys
import uuid

import httpx
from PIL import Image

from local import ROOT, compose_args

ORIGIN = "http://localhost:8080"


def main():
    directory = sys.argv[1] if len(sys.argv) > 1 else "gallery"
    base = (ROOT / ".local/docker").resolve()
    storage = (base / directory).resolve()
    if not storage.is_relative_to(base) or storage == base or not storage.is_dir():
        raise RuntimeError("Prepare an isolated directory beneath .local/docker first")
    with socket.socket() as port:
        port.bind(("127.0.0.1", 8080))
    # Exercise literal runtime transport without using or printing the owner's password.
    password = ' test$literal "quoted" \'single\' \\ ' + uuid.uuid4().hex + ' '
    env = {**os.environ, "GALLERY_OWNER_PASSWORD": password,
           "GALLERY_LOCAL_STORAGE": storage.as_posix()}
    command = compose_args("gallery-verification")

    def compose(*args, capture=False):
        return subprocess.run(command + list(args), env=env, cwd=ROOT, check=True,
                              stdout=subprocess.PIPE if capture else None, text=True).stdout

    if compose("ps", "--all", "--quiet", capture=True).strip():
        raise RuntimeError("Existing gallery-verification containers found; inspect them first")
    compose("config", "--quiet")
    compose("build")
    try:
        compose("up", "--detach", "--wait", "--wait-timeout", "180")
        with httpx.Client(base_url=ORIGIN, headers={"Origin": ORIGIN}, timeout=330) as client:
            def expect(response, code=200):
                assert response.status_code == code, (response.status_code, response.text[:200])
                return response

            for path in ("/", "/admin", "/api/health"):
                expect(client.get(path))
            for asset in re.findall(r'(?:src|href)="(/assets/[^" ]+)"', client.get("/").text):
                expect(client.get(asset))
            expect(client.get("/api/not-a-route"), 404).json()
            expect(client.post("/api/admin/albums"), 401)
            expect(client.post("/api/admin/login", json={"password": password},
                               headers={"Origin": "https://untrusted.example"}), 403)
            cookie = expect(client.post("/api/admin/login", json={"password": password})).headers["set-cookie"]
            assert "HttpOnly" in cookie and "SameSite=strict" in cookie and "Secure" not in cookie
            expect(client.get("/api/admin/session"))
            original = expect(client.get("/api/albums")).json()
            media = {}
            for album in original:
                for photo in album["photos"]:
                    for role in ("thumbnail", "preview", "viewer"):
                        url = photo[role]["src"]
                        response = expect(client.get(url))
                        assert response.headers["cache-control"] == "no-store"
                        media[url] = hashlib.sha256(response.content).hexdigest()
            image = BytesIO()
            Image.new("RGB", (60, 40), "blue").save(image, "JPEG")

            def create(data, count=1, status=200):
                return expect(client.post("/api/admin/albums",
                    data={"title": "Docker smoke test", "request_id": str(uuid.uuid4())},
                    files=[("photos", ("test.jpg", data, "image/jpeg")) for _ in range(count)]), status)

            create(b"not a JPEG", status=422)
            create(image.getvalue() + b"\0" * (20 * 1024 * 1024), status=413)
            # Maximum supported combined payload, plus multipart overhead.
            large = image.getvalue().ljust(20 * 1024 * 1024, b"\0")
            large_id = create(large, count=5).json()["id"]
            expect(client.delete("/api/admin/albums/" + large_id))
            album_id = create(image.getvalue(), count=3).json()["id"]
            albums = expect(client.get("/api/albums")).json()
            new_media = next(a for a in albums if a["id"] == album_id)["photos"][0]["viewer"]["src"]
            ids = [a["id"] for a in albums]
            ordered = list(reversed(ids))
            expect(client.put("/api/admin/albums/order", json={"ids": ordered, "previous": ids}))
            saved_media = expect(client.get(new_media)).content
            compose("up", "--detach", "--force-recreate", "--wait", "--wait-timeout", "180")
            expect(client.get("/api/admin/session"), 401)
            assert [a["id"] for a in expect(client.get("/api/albums")).json()] == ordered
            assert expect(client.get(new_media)).content == saved_media
            expect(client.post("/api/admin/login", json={"password": password}))
            expect(client.delete("/api/admin/albums/" + album_id))
            expect(client.get(new_media), 404)
            remaining = [a["id"] for a in client.get("/api/albums").json()]
            expect(client.put("/api/admin/albums/order", json={"ids": [a["id"] for a in original], "previous": remaining}))
            for url, digest in media.items():
                assert hashlib.sha256(expect(client.get(url)).content).hexdigest() == digest
            expect(client.post("/api/admin/logout"))
            expect(client.get("/api/admin/session"), 401)
            compose("stop", "backend")
            assert client.get("/api/albums").status_code in (502, 504)
            compose("start", "--wait", "backend")
            expect(client.get("/api/albums"))
            print(f"Passed proxy/CMS/recreation checks; preserved {len(original)} albums and {len(media)} media responses.")
    finally:
        compose("down")  # Never --volumes: retain the isolated collection for inspection.


if __name__ == "__main__":
    main()
