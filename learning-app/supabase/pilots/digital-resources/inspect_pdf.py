"""Offline operator tool. Only run in an isolated, resource-limited scanner worker."""
import hashlib
import io
import json
import os
from pathlib import Path
import subprocess
import sys
import pypdf

from pypdf import PdfReader
from pypdf.generic import IndirectObject

BLOCKED = {
    "/A", "/AA", "/OpenAction", "/JS", "/JavaScript", "/EmbeddedFiles", "/EF",
    "/RichMedia", "/XFA", "/AcroForm", "/Launch", "/URI", "/SubmitForm",
    "/GoToR", "/FileAttachment", "/Sound", "/Movie", "/3D", "/Filespec",
    "/EmbeddedFile", "/Collection", "/AF", "/Encrypt", "/Rendition",
}


def check(data):
    if not 0 < len(data) <= 10_000_000 or not data.startswith(b"%PDF-") or not data.rstrip().endswith(b"%%EOF"):
        raise ValueError("Invalid file")
    reader = PdfReader(io.BytesIO(data), strict=True)
    if reader.is_encrypted or not 1 <= len(reader.pages) <= 200:
        raise ValueError("Unsupported document")
    seen = set()
    todo = [reader.trailer]
    for _ in range(100000):
        if not todo:
            return len(reader.pages)
        obj = todo.pop()
        if isinstance(obj, IndirectObject):
            key = (obj.idnum, obj.generation)
            if key not in seen:
                seen.add(key)
                todo.append(obj.get_object())
        elif isinstance(obj, dict):
            if BLOCKED.intersection(obj) or str(obj.get("/Type")) in BLOCKED or str(obj.get("/S")) in BLOCKED:
                raise ValueError("Active content or attachment")
            todo.extend(obj.values())
        elif isinstance(obj, list):
            todo.extend(obj)
    raise ValueError("Document too complex")


def docker_cli():
    executable = Path(os.environ.get("LOCALAPPDATA", "")) / "Programs/DockerDesktop/resources/bin/docker.exe"
    return str(executable) if executable.is_absolute() and executable.is_file() else "docker"


def isolated_pages(data):
    # Only the parser package and this module are available, mounted read-only.
    package = Path(pypdf.__file__).resolve().parent
    script = Path(__file__).resolve()
    cmd = [docker_cli(), "run", "--rm", "-i", "--pull=never", "--network=none",
           "--cpus=0.5", "--memory=192m", "--memory-swap=192m", "--pids-limit=12",
           "--cap-drop=ALL", "--security-opt=no-new-privileges", "--read-only", "--user=65534:65534",
           "--mount", f"type=bind,src={package},dst=/worker/pypdf,readonly",
           "--mount", f"type=bind,src={script},dst=/worker/inspect_pdf.py,readonly",
           "-w", "/worker", "--entrypoint", "timeout", "python:3.13-alpine",
           "30", "python", "-B", "-S", "-c",
           "import sys,inspect_pdf; print(inspect_pdf.check(sys.stdin.buffer.read(10000001)))"]
    result = subprocess.run(cmd, input=data, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                            check=True, timeout=55)
    pages = int(result.stdout)
    if not 1 <= pages <= 200:
        raise ValueError("Invalid page count")
    return pages


def scan(data, docker=False):
    args = ["--quiet", "--fail-if-cvd-older-than=2", "--alert-exceeds-max=yes", "-"]
    if not docker:
        subprocess.run(["clamscan", *args], input=data, check=True, timeout=300)
        return
    # No host filesystem, network, credentials or long-running daemon in the scanner.
    cmd = [docker_cli(), "run", "--rm", "-i", "--pull=never", "--network=none",
           "--cpus=0.75", "--memory=1050m", "--memory-swap=1150m", "--pids-limit=32",
           "--cap-drop=ALL", "--security-opt=no-new-privileges", "--read-only",
           "--tmpfs", "/tmp:rw,noexec,nosuid,nodev,size=64m", "--user=clamav",
           "-v", "growvelt-resource-definitions:/var/lib/clamav:ro",
           "--entrypoint", "timeout", "clamav/clamav:stable", "270", "clamscan", *args]
    subprocess.run(cmd, input=data, check=True, timeout=300)


def inspect(path, docker=False):
    if path.suffix.lower() != ".pdf" or path.is_symlink() or not path.is_file():
        raise ValueError("Expected a PDF")
    with path.open("rb") as source:
        data = source.read(10_000_001)
    if len(data) > 10_000_000:
        raise ValueError("Over quota")
    # Scan and parse the very same bytes. No network uploads or user-controlled command.
    scan(data, docker)
    return {"sha256": hashlib.sha256(data).hexdigest(), "bytes": len(data),
            "pages": isolated_pages(data) if docker else check(data),
            "scanner": "ClamAV + pypdf", "status": "needs-human-review"}


if __name__ == "__main__":
    try:
        print(json.dumps(inspect(Path(sys.argv[1]), docker="--docker" in sys.argv[2:])))
    except Exception:
        print(json.dumps({"status": "quarantined"}))
        sys.exit(1)
