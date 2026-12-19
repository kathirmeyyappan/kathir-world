"""A temporary Modal session for the two-browser voice test."""

import os
import subprocess
import sys
from pathlib import Path
from typing import cast
from urllib.parse import urlencode

import modal

HERE = Path(__file__).resolve().parent
app = modal.App("kathir-world-voice-probe")
image = (
    modal.Image.from_registry("golang:1.26-bookworm", add_python="3.12")
    .apt_install("npm")
    .workdir("/voice")
    .add_local_dir(HERE, "/voice", copy=True, ignore=["**/node_modules/**", "__pycache__", "app.py", "README.md"])
    .run_commands(
        "npm ci --prefix probe --ignore-scripts --no-audit --no-fund",
        "go build -buildvcs=false -mod=readonly -o /usr/local/bin/probe ./probe",
    )
)


@app.server(image=image, port=8000, max_containers=1, target_concurrency=1)
@modal.sessioned()
class Probe:
    @modal.enter()
    def start(self) -> None:
        self.process = subprocess.Popen(["probe", "-addr", ":8000", "-stun", "stun:stun.l.google.com:19302"])

    @modal.exit()
    def stop(self) -> None:
        self.process.terminate()
        self.process.wait(timeout=10)


@app.local_entrypoint()
def main(manual: bool = False, copy_link: bool = False) -> None:
    if copy_link and (not manual or sys.platform != "darwin"):
        raise ValueError("--copy-link requires --manual on macOS")
    server = cast(modal.Server, Probe)
    host = server.get_url()
    if not host:
        raise RuntimeError("No probe URL")
    session = server.sessions.start()
    try:
        url = host.rstrip("/") + "/?" + urlencode({"modal_session_token": session.token})
        if manual:
            print(f"Follow the test logs in another terminal: modal app logs {app.app_id} -f --search seat")
            if copy_link:
                subprocess.run(["/usr/bin/pbcopy"], input=url, text=True, check=True)
                print("Private link copied. Paste it into both browsers or send it privately to one other person.")
            else:
                print(f"Share the entire terminal link privately, including the session token:\n{url}")
            input("Press Enter to close the session.")
        else:
            subprocess.run(["node", "probe/test.mjs"], cwd=HERE, env={**os.environ, "VOICE_URL": url}, check=True)
    finally:
        server.sessions.terminate(session.token)
