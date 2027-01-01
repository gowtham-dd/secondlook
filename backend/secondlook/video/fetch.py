"""Downloads only the parts of the MEVA drone videos that are used, in 4K, without the full 28 GB archive.

MEVA: https://mevadata.org, CC BY 4.0. The clips are stored in one tar file, which can be read in parts.
"""

import http.client
import json
import re
import subprocess
import tarfile
import threading
from collections import deque
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

CLIPS = json.loads(Path(__file__).with_name("clips.json").read_text(encoding="utf-8"))
DATA = Path(__file__).parents[3] / "data" / "videos"
HOST, ARCHIVE = "mevadata-public-01.s3.amazonaws.com", "/uav-drop-01/meva-uav-drop-01.tar"
CHUNK, AHEAD = 1 << 20, 10


def read_range(start: int, size: int) -> bytes:
    for attempt in range(4):
        connection = http.client.HTTPSConnection(HOST, timeout=30)
        try:
            connection.request("GET", ARCHIVE, headers={"Range": f"bytes={start}-{start + size - 1}"})
            answer = connection.getresponse()
            data = answer.read()
            if answer.status == 206 and len(data) == size:
                return data
        except (OSError, http.client.HTTPException):
            if attempt == 3:
                raise
        finally:
            connection.close()
    raise OSError("The archive could not be read")


def members() -> dict[str, tuple[int, int]]:
    """Where each video starts in the archive, and its size."""
    found, position = {}, 0
    while (header := read_range(position, 512)).strip(b"\0"):
        info = tarfile.TarInfo.frombuf(header, "utf-8", "replace")
        if info.isfile():
            # One video is in the archive twice, and its second copy is damaged
            found.setdefault(info.name.removeprefix("./"), (position + 512, info.size))
        position += 512 + (info.size + 511) // 512 * 512
    return found


def serve(where: dict[str, tuple[int, int]]) -> ThreadingHTTPServer:
    """A local address for each video, so that ffmpeg can jump to the part it needs."""
    pool = ThreadPoolExecutor(AHEAD * 2)

    class Handler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, *args):
            pass

        def do_GET(self):
            offset, size = where[self.path.lstrip("/")]
            first, last = re.match(r"bytes=(\d+)-(\d*)", self.headers.get("Range", "bytes=0-")).groups()
            first, last = int(first), min(int(last) if last else size - 1, size - 1)
            self.send_response(206)
            for name, value in (("Content-Range", f"bytes {first}-{last}/{size}"), ("Accept-Ranges", "bytes"), ("Content-Length", last - first + 1), ("Connection", "close")):
                self.send_header(name, str(value))
            self.end_headers()
            self.close_connection = True
            parts = iter(range(first, last + 1, CHUNK))
            waiting: deque = deque()
            try:
                while True:
                    while len(waiting) < AHEAD and (p := next(parts, None)) is not None:
                        waiting.append(pool.submit(read_range, offset + p, min(CHUNK, last + 1 - p)))
                    if not waiting:
                        return
                    self.wfile.write(waiting.popleft().result())
            except OSError:
                for w in waiting:  # ffmpeg has what it needs
                    w.cancel()

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    server.daemon_threads = True
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server


def main() -> None:
    import imageio_ffmpeg

    DATA.mkdir(parents=True, exist_ok=True)
    wanted = {name: clip for name, clip in CLIPS.items() if not (DATA / f"{name}.mp4").exists()}
    if not wanted:
        return print("All clips are here")
    server = serve(members())

    def cut(item):
        name, clip = item
        partial = DATA / f"{name}.part.mp4"
        subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(), "-v", "error", "-y", "-ss", str(clip["start"]), "-i", f"http://127.0.0.1:{server.server_port}/{clip['member']}",
                        "-t", str(clip["seconds"]), "-c", "copy", "-an", str(partial)], check=True)
        partial.replace(DATA / f"{name}.mp4")
        print("saved", name, flush=True)

    with ThreadPoolExecutor(3) as workers:
        list(workers.map(cut, wanted.items()))


if __name__ == "__main__":
    main()
