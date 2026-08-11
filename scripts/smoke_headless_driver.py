#!/usr/bin/env python3
"""JSON-RPC driver for scripts/smoke-headless.sh.

Spawns `python -m tui_gateway.entry` as a child process and drives it over
newline-delimited JSON-RPC on stdio, replicating exactly the sequence an
external embedder (e.g. a Node/TypeScript host — see
integrations/cabinet-adapter/README.md for a frozen reference
implementation of this surface) would use:

    gateway.ready (unprompted)  -> session.create -> prompt.submit
    -> stream of `event` notifications -> message.complete

Every step has an explicit timeout so a hung gateway or a stuck model call
fails the smoke test instead of hanging the caller forever.

Not meant to be run directly by a human — invoked by smoke-headless.sh with
DEIN_AGENT_HOME / HERMES_HOME / PYTHONPATH / HERMES_PYTHON_SRC_ROOT already
set in the environment. Kept as a separate file (rather than inlined in the
shell script) purely for readability; it has no other entry point.
"""

from __future__ import annotations

import json
import os
import queue
import subprocess
import sys
import threading
import time

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

GATEWAY_READY_TIMEOUT_S = 20.0
SESSION_CREATE_TIMEOUT_S = 20.0
FIRST_TOKEN_TIMEOUT_S = 60.0  # covers async agent build + provider cold start
# llama3.2:3b (non-reasoning, small) running on local CPU-only Ollama
# inference on this machine: measured single-turn latency for this prompt is
# ~6s. 60s is a generous multiple of that, not a tuned floor — retighten if
# the target deployment host or model changes.
TURN_TIMEOUT_S = 60.0          # overall budget from prompt.submit to message.complete
SHUTDOWN_GRACE_S = 5.0

PROMPT_TEXT = "Say hello in exactly one short sentence."


def log(msg: str) -> None:
    print(f"[smoke-headless] {msg}", file=sys.stderr, flush=True)


def _pump_stdout(proc: subprocess.Popen, out_q: "queue.Queue[str]") -> None:
    assert proc.stdout is not None
    for line in proc.stdout:
        line = line.strip()
        if line:
            out_q.put(line)
    out_q.put("__STDOUT_CLOSED__")


def _pump_stderr(proc: subprocess.Popen, err_lines: list[str]) -> None:
    assert proc.stderr is not None
    for line in proc.stderr:
        err_lines.append(line.rstrip("\n"))


def next_frame(out_q: "queue.Queue[str]", timeout_s: float) -> dict | None:
    """Read and JSON-decode the next line, or None on timeout/stdout close."""
    deadline = time.monotonic() + timeout_s
    while True:
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            return None
        try:
            line = out_q.get(timeout=remaining)
        except queue.Empty:
            return None
        if line == "__STDOUT_CLOSED__":
            return None
        try:
            return json.loads(line)
        except json.JSONDecodeError:
            log(f"ignoring non-JSON stdout line: {line!r}")
            continue


def fail(msg: str, proc: subprocess.Popen | None, err_lines: list[str]) -> None:
    log(f"SMOKE FAILED: {msg}")
    if err_lines:
        log("---- gateway stderr (tail) ----")
        for line in err_lines[-40:]:
            log(line)
    if proc is not None and proc.poll() is None:
        proc.terminate()
        try:
            proc.wait(timeout=SHUTDOWN_GRACE_S)
        except subprocess.TimeoutExpired:
            proc.kill()
    sys.exit(1)


def main() -> None:
    env = os.environ.copy()
    python_bin = sys.executable

    log(f"spawning: {python_bin} -m tui_gateway.entry (cwd={REPO_ROOT})")
    proc = subprocess.Popen(
        [python_bin, "-m", "tui_gateway.entry"],
        cwd=REPO_ROOT,
        env=env,
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        bufsize=1,
    )

    out_q: "queue.Queue[str]" = queue.Queue()
    err_lines: list[str] = []
    threading.Thread(target=_pump_stdout, args=(proc, out_q), daemon=True).start()
    threading.Thread(target=_pump_stderr, args=(proc, err_lines), daemon=True).start()

    # (a) Unprompted handshake.
    frame = next_frame(out_q, GATEWAY_READY_TIMEOUT_S)
    if frame is None:
        fail("no gateway.ready within timeout (gateway did not start)", proc, err_lines)
    event = frame.get("params", {}) if frame.get("method") == "event" else {}
    if event.get("type") != "gateway.ready":
        fail(f"expected gateway.ready as first frame, got: {frame}", proc, err_lines)
    log("gateway.ready received")

    def send(obj: dict) -> None:
        assert proc.stdin is not None
        proc.stdin.write(json.dumps(obj) + "\n")
        proc.stdin.flush()

    # (b) session.create
    send({"id": "1", "jsonrpc": "2.0", "method": "session.create", "params": {}})
    session_id = None
    deadline = time.monotonic() + SESSION_CREATE_TIMEOUT_S
    while time.monotonic() < deadline:
        frame = next_frame(out_q, max(0.1, deadline - time.monotonic()))
        if frame is None:
            break
        if frame.get("id") == "1":
            if "error" in frame:
                fail(f"session.create returned error: {frame['error']}", proc, err_lines)
            session_id = frame["result"]["session_id"]
            break
        # ignore stray events (e.g. session.info) arriving before the response
    if session_id is None:
        fail("no session.create response within timeout", proc, err_lines)
    log(f"session.create OK, session_id={session_id}")

    # (c) prompt.submit
    send(
        {
            "id": "2",
            "jsonrpc": "2.0",
            "method": "prompt.submit",
            "params": {"session_id": session_id, "text": PROMPT_TEXT},
        }
    )
    log(f"prompt.submit sent: {PROMPT_TEXT!r}")

    # (d) collect events until message.complete
    final_text = None
    status = None
    saw_message_start = False
    delta_chunks = 0
    deadline = time.monotonic() + TURN_TIMEOUT_S
    first_content_deadline = time.monotonic() + FIRST_TOKEN_TIMEOUT_S
    while time.monotonic() < deadline:
        remaining = min(deadline, first_content_deadline) - time.monotonic() if not saw_message_start else deadline - time.monotonic()
        frame = next_frame(out_q, max(0.1, remaining))
        if frame is None:
            break
        if frame.get("method") != "event":
            continue
        params = frame.get("params", {})
        etype = params.get("type")
        if etype == "message.start":
            saw_message_start = True
            log("event: message.start")
        elif etype == "message.delta":
            delta_chunks += 1
        elif etype == "error":
            fail(f"gateway emitted error event: {params}", proc, err_lines)
        elif etype == "message.complete":
            payload = params.get("payload", {})
            status = payload.get("status")
            final_text = payload.get("text")
            log(f"event: message.complete status={status!r} delta_chunks={delta_chunks}")
            break
        # ignore session.info, session.title, etc.

    if final_text is None:
        fail("no message.complete within timeout", proc, err_lines)

    if status != "complete":
        fail(f"turn did not complete successfully (status={status!r}, text={final_text!r})", proc, err_lines)

    if not final_text.strip():
        fail("message.complete returned an empty response text", proc, err_lines)

    # (e) graceful teardown
    try:
        send({"id": "3", "jsonrpc": "2.0", "method": "session.close", "params": {"session_id": session_id}})
    except Exception:
        pass
    if proc.stdin:
        try:
            proc.stdin.close()
        except Exception:
            pass
    try:
        proc.wait(timeout=SHUTDOWN_GRACE_S)
    except subprocess.TimeoutExpired:
        proc.terminate()
        try:
            proc.wait(timeout=SHUTDOWN_GRACE_S)
        except subprocess.TimeoutExpired:
            proc.kill()

    print("SMOKE OK")
    print(f"Model response: {final_text.strip()}")
    sys.exit(0)


if __name__ == "__main__":
    main()
