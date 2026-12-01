# -*- coding: utf-8 -*-
"""零日训练营 · 本地游戏服务（M1 骨架）

功能：
  · 静态站点（web/，没有则回落到 prototype/mockup/）
  · GET  /api/health          VM 状态 + SSH 就绪 + 内容统计
  · GET  /api/content         读取 content/packs/main 的内容包
  · GET  /api/vm/status       VM 状态
  · POST /api/vm/start|reset  启动 / 重置靶机（VirtualBox）
  · WS   /term                paramiko SSH PTY ↔ 浏览器 xterm.js

用法：
  python server/app.py
  浏览器打开 http://127.0.0.1:8766
"""
from __future__ import annotations

import asyncio
import json
import os
import shlex
import socket
import subprocess
import sys
import threading
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

import paramiko
import websockets

from provision import provision_target

ROOT = Path(__file__).resolve().parent.parent
CONFIG_PATH = ROOT / "config" / "server.json"
if not CONFIG_PATH.exists():
    CONFIG_PATH = ROOT / "config" / "server.example.json"
CFG = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))

WEB_DIR = ROOT / "web"
if not (WEB_DIR / "index.html").exists():
    WEB_DIR = ROOT / "prototype" / "mockup"

VBM = CFG["vm"]["vbm"]
VM = CFG["vm"]["name"]
SNAPSHOT = CFG["vm"].get("snapshot", "base-v3")
BACKEND = os.environ.get("ZERODAY_BACKEND", CFG["vm"].get("backend", "virtualbox")).lower()
CONTAINER = CFG["vm"].get("docker_container", "zeroday-target")
COMPOSE_FILE = CFG["vm"].get("docker_compose", "docker-compose.yml")
SSH_HOST = CFG["ssh"]["host"]
SSH_PORT = int(CFG["ssh"]["port"])
SSH_USER = CFG["ssh"]["user"]
SSH_PWD = CFG["ssh"]["password"]


def vbm(*args, timeout=240):
    try:
        r = subprocess.run([VBM, *args], capture_output=True, text=True, timeout=timeout)
        return r.returncode, (r.stdout or "").strip(), (r.stderr or "").strip()
    except Exception as e:
        return 1, "", repr(e)


def docker(*args, timeout=180):
    try:
        r = subprocess.run(["docker", *args], cwd=str(ROOT), capture_output=True, text=True, timeout=timeout)
        return r.returncode, (r.stdout or "").strip(), (r.stderr or "").strip()
    except Exception as e:
        return 1, "", repr(e)


def vm_state() -> str:
    if BACKEND == "docker":
        rc, out, err = docker("inspect", "-f", "{{.State.Running}}", CONTAINER, timeout=20)
        if rc != 0:
            return "missing"
        return "running" if out.strip().lower() == "true" else "stopped"
    rc, out, err = vbm("showvminfo", VM, "--machinereadable", timeout=30)
    if rc != 0:
        return "missing"
    for line in out.splitlines():
        if line.startswith("VMState="):
            return line.split("=", 1)[1].strip('"')
    return "unknown"


def vm_start():
    if BACKEND == "docker":
        rc, out, err = docker("start", CONTAINER, timeout=60)
        if rc == 0:
            return rc, out, err
        return docker("compose", "-f", str(ROOT / COMPOSE_FILE), "up", "-d", "--build", timeout=600)
    return vbm("startvm", VM, "--type", "headless")


def vm_stop():
    if BACKEND == "docker":
        return docker("stop", CONTAINER, timeout=60)
    return vbm("controlvm", VM, "poweroff")


def ssh_ready(timeout=3) -> bool:
    try:
        with socket.create_connection((SSH_HOST, SSH_PORT), timeout=timeout) as s:
            s.settimeout(timeout)
            banner = s.recv(64)
            return banner.startswith(b"SSH-")
    except Exception:
        return False




def ssh_exec(cmd, timeout=15):
    """在靶机里执行一条命令，返回 (rc, stdout, stderr)。"""
    client = paramiko.SSHClient()
    client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    try:
        client.connect(SSH_HOST, port=SSH_PORT, username=SSH_USER, password=SSH_PWD,
                       timeout=8, banner_timeout=10, auth_timeout=8)
        _, out, err = client.exec_command(cmd, timeout=timeout)
        o = out.read().decode("utf-8", "replace")
        e = err.read().decode("utf-8", "replace")
        rc = out.channel.recv_exit_status()
        return rc, o, e
    except Exception as ex:
        return 1, "", repr(ex)
    finally:
        client.close()


def content_bundle():
    pack = ROOT / "content" / "packs" / "main"
    out = {"manifest": None, "knowledge": {}, "missions": {}, "locales": {}}
    try:
        out["manifest"] = json.loads((pack / "manifest.json").read_text(encoding="utf-8"))
        loc_dir = pack / "locales"
        if loc_dir.exists():
            for lp in sorted(loc_dir.glob("*.json")):
                out["locales"][lp.stem] = json.loads(lp.read_text(encoding="utf-8"))
        for p in sorted((pack / "knowledge").glob("*.json")):
            card = json.loads(p.read_text(encoding="utf-8"))
            out["knowledge"][card["id"]] = card
        for p in sorted((pack / "missions").glob("*.json")):
            m = json.loads(p.read_text(encoding="utf-8"))
            out["missions"][m["id"]] = m
    except Exception as e:
        out["error"] = repr(e)
    return out


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(WEB_DIR), **kwargs)

    def log_message(self, fmt, *args):
        sys.stderr.write("[http] " + (fmt % args) + "\n")

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def _json(self, obj, code=200):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path.startswith("/api/health"):
            bundle = content_bundle()
            return self._json({
                "ok": True,
                "vm": {"name": VM, "state": vm_state()},
                "ssh": {"host": SSH_HOST, "port": SSH_PORT, "ready": ssh_ready()},
                "content": {
                    "missions": len(bundle.get("missions", {})),
                    "knowledge": len(bundle.get("knowledge", {})),
                    "error": bundle.get("error"),
                },
                "web_dir": str(WEB_DIR.relative_to(ROOT)),
                "time": time.time(),
            })
        if self.path.startswith("/api/content"):
            return self._json(content_bundle())
        if self.path.startswith("/api/check/file_state"):
            q = parse_qs(urlparse(self.path).query)
            path = (q.get("path") or [""])[0]
            want = (q.get("mode") or [""])[0]
            if not path:
                return self._json({"ok": False, "error": "missing path"}, 400)
            rc, out, err = ssh_exec("stat -c '%a' " + shlex.quote(path))
            if rc != 0:
                return self._json({"ok": False, "exists": False, "error": (err or out).strip()})
            mode = out.strip()
            return self._json({"ok": True, "exists": True, "mode": mode, "match": (not want) or mode == want})
        if self.path.startswith("/api/check/file_content"):
            q = parse_qs(urlparse(self.path).query)
            path = (q.get("path") or [""])[0]
            if not path:
                return self._json({"ok": False, "error": "missing path"}, 400)
            rc, out, err = ssh_exec("cat " + shlex.quote(path))
            return self._json({"ok": rc == 0, "content": out, "error": (err or "").strip()})
        if self.path.startswith("/api/complete"):
            q = parse_qs(urlparse(self.path).query)
            prefix = (q.get("prefix") or [""])[0]
            if not prefix:
                return self._json({"ok": True, "items": []})
            cmd = "cd /home/cadet && ls -dp -- " + shlex.quote(prefix) + "* 2>/dev/null"
            rc, out, err = ssh_exec(cmd)
            items = [x for x in out.splitlines() if x.strip()]
            return self._json({"ok": True, "items": items})
        if self.path.startswith("/api/vm/status"):
            return self._json({"ok": True, "vm": VM, "state": vm_state(), "ssh": ssh_ready()})
        return super().do_GET()

    def do_POST(self):
        if self.path.startswith("/api/vm/start"):
            state = vm_state()
            if state != "running":
                rc, out, err = vm_start()
                if rc != 0:
                    return self._json({"ok": False, "error": err or out}, 500)
            deadline = time.time() + 90
            while time.time() < deadline and not ssh_ready():
                time.sleep(2)
            return self._json({"ok": ssh_ready(), "state": vm_state(), "ssh": ssh_ready()})
        if self.path.startswith("/api/vm/reset"):
            if vm_state() == "running":
                vm_stop()
                for _ in range(20):
                    if vm_state() != "running":
                        break
                    time.sleep(1)
            if BACKEND == "docker" and vm_state() == "missing":
                rc, out, err = docker("compose", "-f", str(ROOT / COMPOSE_FILE), "up", "-d", "--build", timeout=600)
            elif BACKEND == "docker":
                rc, out, err = docker("restart", CONTAINER, timeout=120)
            else:
                rc, out, err = vm_start()
            if rc != 0:
                return self._json({"ok": False, "error": err or out}, 500)
            deadline = time.time() + 120
            while time.time() < deadline and not ssh_ready():
                time.sleep(2)
            if not ssh_ready():
                return self._json({"ok": False, "error": "SSH 未就绪", "state": vm_state()}, 500)
            prov = provision_target(SSH_HOST, SSH_PORT, SSH_USER, SSH_PWD)
            return self._json({"ok": prov["ok"], "state": vm_state(), "ssh": True, "mode": prov["mode"], "errors": prov["errors"]})
        return self._json({"ok": False, "error": "unknown endpoint"}, 404)


async def term_handler(ws):
    """浏览器 WebSocket ↔ SSH PTY。"""
    print("[ws] open", flush=True)
    client = paramiko.SSHClient()
    client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    try:
        await asyncio.to_thread(
            client.connect, SSH_HOST, port=SSH_PORT, username=SSH_USER, password=SSH_PWD,
            timeout=8, banner_timeout=10, auth_timeout=8,
        )
        chan = client.invoke_shell(term="xterm-256color", width=120, height=30)
        await ws.send(json.dumps({"type": "ready", "host": SSH_HOST, "port": SSH_PORT}))
    except Exception as e:
        print("[ws] connect error", repr(e), flush=True)
        await ws.send(json.dumps({"type": "error", "message": "SSH 连接失败: " + repr(e)}))
        client.close()
        return

    loop = asyncio.get_running_loop()
    queue: asyncio.Queue = asyncio.Queue()

    def reader():
        while True:
            try:
                data = chan.recv(4096)
            except Exception as ex:
                print("[ws] reader end", repr(ex), flush=True)
                data = b""
            if not data:
                loop.call_soon_threadsafe(queue.put_nowait, None)
                break
            loop.call_soon_threadsafe(queue.put_nowait, data)

    threading.Thread(target=reader, daemon=True).start()

    async def pump_out():
        while True:
            data = await queue.get()
            if data is None:
                break
            await ws.send(data.decode("utf-8", "replace"))

    out_task = asyncio.create_task(pump_out())
    try:
        async for msg in ws:
            if isinstance(msg, bytes):
                chan.send(msg)
                continue
            try:
                j = json.loads(msg)
            except Exception:
                chan.send(msg)
                continue
            if not isinstance(j, dict):
                chan.send(msg)
                continue
            if j.get("type") == "resize":
                try:
                    chan.resize_pty(width=int(j.get("cols", 120)), height=int(j.get("rows", 30)))
                except Exception:
                    pass
            elif j.get("type") == "input":
                chan.send(j.get("data", ""))
    except Exception as ex:
        print("[ws] loop error", repr(ex), flush=True)
    finally:
        print("[ws] close", flush=True)
        out_task.cancel()
        try:
            chan.close()
        except Exception:
            pass
        client.close()


async def main():
    http_cfg = CFG["http"]
    ws_cfg = CFG["ws"]

    def serve_http():
        srv = ThreadingHTTPServer((http_cfg["host"], int(http_cfg["port"])), Handler)
        print("[http] http://%s:%s/  (web: %s)" % (http_cfg["host"], http_cfg["port"], WEB_DIR), flush=True)
        srv.serve_forever()

    threading.Thread(target=serve_http, daemon=True).start()

    async with websockets.serve(term_handler, ws_cfg["host"], int(ws_cfg["port"]), max_size=2**20):
        print("[ws]   ws://%s:%s/term" % (ws_cfg["host"], ws_cfg["port"]), flush=True)
        print("[vm]   %s state=%s ssh=%s" % (VM, vm_state(), ssh_ready()), flush=True)
        await asyncio.Future()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        pass
