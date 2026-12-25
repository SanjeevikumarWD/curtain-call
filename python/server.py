"""Curtain Call: an online photo booth for up to four friends, in one file.

Run it:       python booth.py
Then open:    http://localhost:8787

Needs Python 3.9 or newer and nothing else. The first start downloads the
cutout engine (about 14 MB) into a "booth_files" folder next to this file.

Cameras only work on http://localhost or on an https:// address. To invite
friends elsewhere, run this on a host that gives you https.

Optional environment variables:
  PORT                                 port to listen on (hosts usually set this)
  HOST                                 address to listen on
  TRUST_PROXY=1                        set this behind a host's load balancer
  TURN_KEY_ID, TURN_KEY_API_TOKEN      Cloudflare relay, for strict networks
  TURN_URLS, TURN_SECRET               or your own coturn relay
"""
import asyncio
import base64
import gzip
import hashlib
import hmac
import json
import math
import os
import re
import secrets
import struct
import sys
import tempfile
import time
import urllib.request
import uuid
import zlib
from pathlib import Path
from urllib.parse import unquote, urlsplit

if sys.version_info < (3, 9):
    sys.exit("Curtain Call needs Python 3.9 or newer.")

PORT = int(os.environ.get("PORT") or 8787)
# On your own computer, only you can reach it. Hosts set PORT and need it open.
HOST = os.environ.get("HOST") or ("0.0.0.0" if os.environ.get("PORT") else "127.0.0.1")
ATTEMPTS_PER_MINUTE = int(os.environ.get("ATTEMPTS_PER_MINUTE") or 30)

# Films, backdrops, layouts and defaults, copied from shared/protocol.ts when this file is packed.
SHARED = json.loads("""#SHARED#""")

MAX_PEOPLE = 4
CODE_LENGTH = 6
CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"  # no 0/O, 1/I/L
FIRST_SHOT_DELAY = 4200
SHOT_INTERVAL = 4600
RECONNECT_GRACE = 45
MAX_MESSAGE = 64 * 1024

_started, _tick = time.time(), time.perf_counter()


def now():
    """Milliseconds. time.time() alone moves in 15 ms steps on some Windows versions."""
    return (_started + time.perf_counter() - _tick) * 1000


# ---------------------------------------------------------------- messages

class Bad(Exception):
    pass


def need(ok):
    if not ok:
        raise Bad()


def text(v, longest, shortest=1):
    need(isinstance(v, str) and shortest <= len(v) <= longest)
    return v


def number(v, low=-math.inf, high=math.inf):
    need(isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v) and low <= v <= high)
    return v


def whole(v, low=-2**53, high=2**53):
    need(number(v, low, high) == int(v))
    return int(v)


def one_of(*options):
    def check(v):
        need(isinstance(v, str) and v in options)
        return v
    return check


def person(v):
    need(isinstance(v, str))
    return text(v.strip(), 24)


SETTINGS = {
    "style": one_of("scene", "split"),
    "backdrop": one_of(*SHARED["backdrops"]),
    "layout": one_of(*SHARED["shots"]),
    "film": one_of(*SHARED["films"]),
    "intensity": lambda v: number(v, 0, 1),
}


def parse(raw):
    """Turns a message into a clean dict, or raises Bad. Nothing unknown gets through."""
    try:
        m = json.loads(raw)
        need(isinstance(m, dict))
        t = m.get("t")
        if t in ("shoot", "again", "leave"):
            return {"t": t}
        if t == "ping":
            return {"t": t, "c": number(m.get("c"))}
        if t == "create":
            return {"t": t, "name": person(m.get("name"))}
        if t == "join":
            token = m.get("token")
            return {"t": t, "code": text(m.get("code"), 12, 0), "name": person(m.get("name")),
                    "token": None if token is None else text(token, 64, 0)}
        if t == "signal":
            return {"t": t, "to": text(m.get("to"), 32), "epoch": whole(m.get("epoch")), "data": m.get("data")}
        if t == "settings":
            patch = m.get("patch")
            need(isinstance(patch, dict))
            return {"t": t, "patch": {k: check(patch[k]) for k, check in SETTINGS.items() if k in patch}}
        if t == "place":
            p = m.get("place")
            need(isinstance(p, dict))
            return {"t": t, "id": text(m.get("id"), 32), "place": {
                "x": number(p.get("x"), -0.3, 1.3), "y": number(p.get("y"), 1, 1.6), "s": number(p.get("s"), 0.4, 2.2)}}
        if t == "ready":
            need(isinstance(m.get("ready"), bool))
            return {"t": t, "ready": m["ready"]}
        if t == "retake":
            return {"t": t, "index": whole(m.get("index"), 0, 5)}
    except (ValueError, OverflowError, RecursionError):
        pass
    raise Bad()


# ------------------------------------------------------------------- rooms

class Seat:
    def __init__(self, name, send):
        self.member = {"id": uuid.uuid4().hex[:8], "name": name, "ready": False, "connected": True, "epoch": 1}
        self.token = secrets.token_urlsafe(24)
        self.send = send
        self.drop_timer = None

    @property
    def id(self):
        return self.member["id"]


class Room:
    def __init__(self, code):
        self.seats = {}
        self.phase_timer = None
        self.state = {
            "code": code, "hostId": "", "members": [], "places": {}, "phase": "lobby", "shoot": None,
            "settings": dict(SHARED["defaults"]),
        }


class Connection:
    def __init__(self, room, seat, send):
        self.room, self.seat, self.send = room, seat, send


def cancel(timer):
    if timer:
        timer.cancel()


class Rooms:
    def __init__(self):
        self.rooms = {}

    def create(self, name, send):
        while True:
            code = "".join(secrets.choice(CODE_ALPHABET) for _ in range(CODE_LENGTH))
            if code not in self.rooms:
                break
        room = self.rooms[code] = Room(code)
        return self.seat(room, name, send)

    def join(self, raw_code, name, token, send):
        room = self.rooms.get(re.sub(r"[^A-Z0-9]", "", raw_code.upper())[:CODE_LENGTH])
        if not room:
            return "no-room"
        if token:
            for seat in room.seats.values():
                if hmac.compare_digest(seat.token.encode(), token.encode("utf-8", "replace")):
                    cancel(seat.drop_timer)
                    seat.send = send
                    seat.member.update(connected=True, epoch=seat.member["epoch"] + 1, name=name)
                    return Connection(room, seat, send)
        if len(room.seats) >= MAX_PEOPLE:
            return "full"
        if room.state["phase"] != "lobby":
            return "busy"
        return self.seat(room, name, send)

    def seat(self, room, name, send):
        seat = Seat(name, send)
        room.seats[seat.id] = seat
        room.state["hostId"] = room.state["hostId"] or seat.id
        self.sync(room)
        return Connection(room, seat, send)

    def sync(self, room):
        room.state["members"] = [s.member for s in room.seats.values()]

    def broadcast(self, room):
        self.sync(room)
        for seat in list(room.seats.values()):
            if seat.send:
                seat.send({"t": "state", "room": room.state})

    def disconnect(self, conn):
        """The socket closed. Hold the seat for a while in case it was only a bad connection."""
        room, seat = conn.room, conn.seat
        if seat.send is not conn.send:
            return  # a newer connection already took this seat, or they left
        seat.send = None
        seat.member.update(connected=False, ready=False)
        self.pass_host(room)
        seat.drop_timer = asyncio.get_running_loop().call_later(RECONNECT_GRACE, self.remove, room, seat)
        self.broadcast(room)

    def remove(self, room, seat):
        cancel(seat.drop_timer)
        seat.send = None
        seat.member["connected"] = False
        room.seats.pop(seat.id, None)
        room.state["places"].pop(seat.id, None)
        if not room.seats:
            cancel(room.phase_timer)
            self.rooms.pop(room.state["code"], None)
            return
        self.pass_host(room)
        self.broadcast(room)

    def pass_host(self, room):
        host = room.seats.get(room.state["hostId"])
        if host and host.member["connected"]:
            return
        for seat in room.seats.values():
            if seat.member["connected"]:
                room.state["hostId"] = seat.id
                return

    def handle(self, conn, msg):
        room, seat, state, t = conn.room, conn.seat, conn.room.state, msg["t"]
        if seat.send is not conn.send:
            return  # this connection no longer holds the seat
        host = state["hostId"] == seat.id
        if t == "signal":
            target = room.seats.get(msg["to"])
            if target and target.send and target.member["epoch"] == msg["epoch"]:
                target.send({"t": "signal", "from": seat.id, "epoch": seat.member["epoch"], "data": msg["data"]})
            return
        if t == "settings":
            if not host or state["phase"] != "lobby":
                return
            state["settings"].update(msg["patch"])
        elif t == "place":
            if state["phase"] != "lobby" or msg["id"] not in room.seats:
                return
            state["places"][msg["id"]] = msg["place"]
        elif t == "ready":
            seat.member["ready"] = msg["ready"]
        elif t == "shoot":
            if not host or state["phase"] != "lobby":
                return
            self.schedule(room, list(range(SHARED["shots"][state["settings"]["layout"]])), True)
        elif t == "retake":
            if not host or state["phase"] != "finish" or not any(s["index"] == msg["index"] for s in state["shoot"]["shots"]):
                return
            self.schedule(room, [msg["index"]], False)
        elif t == "again":
            if not host or state["phase"] != "finish":
                return
            state.update(phase="lobby", shoot=None)
            for s in room.seats.values():
                s.member["ready"] = False
        elif t == "leave":
            return self.remove(room, seat)
        else:
            return
        self.broadcast(room)

    def schedule(self, room, indexes, fresh):
        state = room.state
        start = now() + FIRST_SHOT_DELAY
        people = [s.id for s in room.seats.values() if s.member["connected"]]
        previous = [] if fresh else state["shoot"]["shots"]
        takes = {s["index"]: s["take"] for s in previous}
        added = [{
            "index": index, "take": takes.get(index, 0) + 1, "at": start + i * SHOT_INTERVAL, "people": people,
            "style": state["settings"]["style"], "backdrop": state["settings"]["backdrop"],
            "layout": state["settings"]["layout"], "places": dict(state["places"]),
        } for i, index in enumerate(indexes)]
        kept = [s for s in previous if s["index"] not in indexes]
        state["shoot"] = {
            "id": uuid.uuid4().hex[:8] if fresh else state["shoot"]["id"],
            "shots": sorted(kept + added, key=lambda s: s["index"]),
        }
        state["phase"] = "shooting"
        cancel(room.phase_timer)
        wait = (added[-1]["at"] - now() + 1100) / 1000
        room.phase_timer = asyncio.get_running_loop().call_later(wait, self.finish, room)

    def finish(self, room):
        room.state["phase"] = "finish"
        self.broadcast(room)


# ------------------------------------------------------------------- relay

STUN = {"urls": "stun:stun.cloudflare.com:3478"}
RELAY_SECONDS = 6 * 60 * 60


def ice_servers():
    env = os.environ
    if env.get("TURN_KEY_ID") and env.get("TURN_KEY_API_TOKEN"):
        try:
            request = urllib.request.Request(
                "https://rtc.live.cloudflare.com/v1/turn/keys/%s/credentials/generate-ice-servers" % env["TURN_KEY_ID"],
                data=json.dumps({"ttl": RELAY_SECONDS}).encode(),
                headers={"Authorization": "Bearer " + env["TURN_KEY_API_TOKEN"],
                         "Content-Type": "application/json", "User-Agent": "photo-booth"})
            with urllib.request.urlopen(request, timeout=4) as r:
                servers = json.load(r)["iceServers"]
            return servers if isinstance(servers, list) else [servers]
        except Exception as err:
            print("Relay credentials failed, continuing without a relay:", err, file=sys.stderr)
    elif env.get("TURN_URLS") and env.get("TURN_SECRET"):
        username = "%d:booth" % (time.time() + RELAY_SECONDS)
        digest = hmac.new(env["TURN_SECRET"].encode(), username.encode(), hashlib.sha1).digest()
        return [STUN, {"urls": [u.strip() for u in env["TURN_URLS"].split(",")],
                       "username": username, "credential": base64.b64encode(digest).decode()}]
    return [STUN]


# ------------------------------------------------------------------- files

TYPES = {".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".wasm": "application/wasm",
         ".svg": "image/svg+xml", ".woff2": "font/woff2"}
HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Permissions-Policy": "camera=(self), microphone=(self)",
    "Content-Security-Policy": "; ".join([
        "default-src 'self'", "script-src 'self' 'wasm-unsafe-eval' blob:", "style-src 'self' 'unsafe-inline'",
        "img-src 'self' blob: data:", "media-src 'self' blob:", "font-src 'self' data:",
        "connect-src 'self' blob: data: ws: wss:", "worker-src 'self' blob:", "frame-ancestors 'none'",
        "base-uri 'none'", "object-src 'none'"]),
}


def squeeze(data):
    return gzip.compress(data, 6, mtime=0)


def fetch_engine_file(url, sha256):
    """Downloads one file, keeps it for next time, and refuses anything but the tested version."""
    name = sha256[:16]
    folders = [Path(tempfile.gettempdir()) / "booth_files"]
    if "__file__" in globals():
        folders.insert(0, Path(__file__).resolve().parent / "booth_files")
    for folder in folders:
        try:
            data = (folder / name).read_bytes()
        except OSError:
            continue
        if hashlib.sha256(data).hexdigest() == sha256:
            return data
    request = urllib.request.Request(url, headers={"User-Agent": "photo-booth"})
    with urllib.request.urlopen(request, timeout=60) as r:
        data = r.read(40_000_000)
    if hashlib.sha256(data).hexdigest() != sha256:
        raise ValueError("the download is not the expected version")
    for folder in folders:
        try:
            folder.mkdir(exist_ok=True)
            part = folder / (name + ".part")
            part.write_bytes(data)
            part.replace(folder / name)
            break
        except OSError:
            continue
    return data


class Files:
    def __init__(self):
        self.ready = {}  # path -> (plain, gzipped or None)
        self.loading = {}
        packed = zlib.decompress(base64.b64decode(APP))
        size = struct.unpack(">I", packed[:4])[0]
        at = 4 + size
        for path, length in json.loads(packed[4:at]):
            self.add(path, packed[at:at + length])
            at += length

    def add(self, path, data):
        self.ready[path] = (data, None if path.endswith(".woff2") else squeeze(data))

    async def load(self, path):
        url, sha256 = ENGINE[path]
        try:
            data = await asyncio.to_thread(fetch_engine_file, url, sha256)
            self.ready[path] = (data, await asyncio.to_thread(squeeze, data))
        except Exception as err:
            print("Cutouts are not available yet. Could not download %s: %s" % (url, err), file=sys.stderr)
        finally:
            self.loading.pop(path, None)

    async def get(self, path):
        if path in ENGINE and path not in self.ready:
            if path not in self.loading:
                self.loading[path] = asyncio.ensure_future(self.load(path))
            await asyncio.shield(self.loading[path])
        return self.ready.get(path)


# ------------------------------------------------------------- web server

REASONS = {200: "OK", 400: "Bad Request", 404: "Not Found", 405: "Method Not Allowed", 426: "Upgrade Required"}


class Closed(Exception):
    pass


class Socket:
    """The small part of the WebSocket protocol (RFC 6455) that the booth needs."""

    def __init__(self, reader, writer):
        self.reader, self.writer = reader, writer
        self.alive = True
        self.closing = False

    def frame(self, op, data=b""):
        if self.closing or self.writer.is_closing():
            return
        n = len(data)
        head = bytes([0x80 | op])
        if n < 126:
            head += bytes([n])
        elif n < 65536:
            head += struct.pack(">BH", 126, n)
        else:
            head += struct.pack(">BQ", 127, n)
        self.writer.write(head + data)
        if self.writer.transport.get_write_buffer_size() > 2_000_000:
            self.writer.transport.abort()  # they stopped reading

    def send(self, message):
        self.frame(1, json.dumps(message, separators=(",", ":")).encode())

    def close(self, code):
        self.frame(8, struct.pack(">H", code))
        self.closing = True

    async def receive(self):
        whole_message, started = b"", False
        while True:
            first, second = await self.reader.readexactly(2)
            fin, op, n = first & 0x80, first & 0x0F, second & 0x7F
            if first & 0x70 or not second & 0x80:
                self.close(1002)
                raise Closed()
            if op >= 8 and (n > 125 or not fin):
                self.close(1002)
                raise Closed()
            if n == 126:
                n = struct.unpack(">H", await self.reader.readexactly(2))[0]
            elif n == 127:
                n = struct.unpack(">Q", await self.reader.readexactly(8))[0]
            if n + len(whole_message) > MAX_MESSAGE:
                self.close(1009)
                raise Closed()
            mask = await self.reader.readexactly(4)
            data = await self.reader.readexactly(n)
            if n:
                key = (mask * (n // 4 + 1))[:n]
                data = (int.from_bytes(data, "big") ^ int.from_bytes(key, "big")).to_bytes(n, "big")
            if op == 8:
                self.close(1000)
                raise Closed()
            if op == 9:
                self.frame(10, data)
            elif op == 10:
                self.alive = True
            elif op in (0, 1, 2):
                if (op == 0) != started:
                    self.close(1002)
                    raise Closed()
                started = True
                whole_message += data
                if fin:
                    return whole_message
            else:
                self.close(1002)
                raise Closed()


class Booth:
    def __init__(self):
        self.files = Files()
        self.rooms = Rooms()
        self.attempts = {}

    async def visit(self, reader, writer):
        try:
            head = await asyncio.wait_for(reader.readuntil(b"\r\n\r\n"), 20)
            lines = head.decode("latin-1").split("\r\n")
            method, target, _ = lines[0].split(" ", 2)
            headers = {}
            for line in lines[1:]:
                if ":" in line:
                    key, value = line.split(":", 1)
                    headers[key.strip().lower()] = value.strip()
            path = unquote(urlsplit(target).path) or "/"
            if path == "/ws":
                await self.socket(reader, writer, headers)
            else:
                await self.page(writer, method, path, headers)
        except (asyncio.IncompleteReadError, asyncio.LimitOverrunError, asyncio.TimeoutError, OSError, ValueError, Closed):
            pass
        finally:
            try:
                writer.close()
                await asyncio.wait_for(writer.wait_closed(), 10)
            except (asyncio.TimeoutError, OSError):
                writer.transport.abort()

    async def reply(self, writer, status, body=b"", extra=None, send_body=True):
        headers = {**HEADERS, "Content-Type": "text/plain; charset=utf-8", "Content-Length": len(body), "Connection": "close", **(extra or {})}
        head = "HTTP/1.1 %d %s\r\n" % (status, REASONS[status]) + "".join("%s: %s\r\n" % h for h in headers.items()) + "\r\n"
        writer.write(head.encode("latin-1") + (body if send_body else b""))
        await writer.drain()

    async def page(self, writer, method, path, headers):
        if path == "/health":
            return await self.reply(writer, 200, b"ok")
        if method not in ("GET", "HEAD"):
            return await self.reply(writer, 405)
        found = await self.files.get(path)
        if not found:
            if "." in path.rsplit("/", 1)[-1]:
                return await self.reply(writer, 404, b"Not found")
            path = "/index.html"  # room links such as /ABC234
            found = self.files.ready[path]
        plain, small = found
        packed = small is not None and re.search(r"\bgzip\b", headers.get("accept-encoding", ""))
        extra = {"Content-Type": TYPES.get(os.path.splitext(path)[1], "application/octet-stream"), "Vary": "Accept-Encoding",
                 "Cache-Control": "public, max-age=31536000, immutable" if path.startswith("/assets/") else "no-cache"}
        if packed:
            extra["Content-Encoding"] = "gzip"
        await self.reply(writer, 200, small if packed else plain, extra, method == "GET")

    async def socket(self, reader, writer, headers):
        key = headers.get("sec-websocket-key")
        if headers.get("upgrade", "").lower() != "websocket" or not key:
            return await self.reply(writer, 426)
        accept = base64.b64encode(hashlib.sha1((key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").encode()).digest()).decode()
        writer.write(("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
                      "Sec-WebSocket-Accept: %s\r\n\r\n" % accept).encode())
        address = (writer.get_extra_info("peername") or ["?"])[0]
        if os.environ.get("TRUST_PROXY"):
            address = headers.get("x-forwarded-for", "").split(",")[-1].strip() or address
        ws = Socket(reader, writer)
        send = ws.send  # one object, so rooms can tell connections apart
        conn, window, budget = None, time.monotonic(), 300
        beat = asyncio.ensure_future(self.heartbeat(ws))
        try:
            while True:
                raw = await ws.receive()
                if time.monotonic() - window > 5:
                    window, budget = time.monotonic(), 300
                budget -= 1
                if budget < 0:
                    ws.close(1008)
                    return
                try:
                    msg = parse(raw)
                except Bad:
                    send({"t": "error", "code": "bad-message"})
                    continue
                if msg["t"] == "ping":
                    send({"t": "pong", "c": msg["c"], "s": now()})
                elif conn:
                    self.rooms.handle(conn, msg)
                elif msg["t"] in ("create", "join"):
                    self.attempts[address] = self.attempts.get(address, 0) + 1
                    if self.attempts[address] > ATTEMPTS_PER_MINUTE:
                        send({"t": "error", "code": "slow-down"})
                        continue
                    ice = await asyncio.to_thread(ice_servers)
                    if writer.is_closing():
                        return
                    result = (self.rooms.create(msg["name"], send) if msg["t"] == "create"
                              else self.rooms.join(msg["code"], msg["name"], msg["token"], send))
                    if isinstance(result, str):
                        send({"t": "error", "code": result})
                        continue
                    conn = result
                    send({"t": "joined", "you": conn.seat.id, "token": conn.seat.token, "room": conn.room.state, "ice": ice})
                    self.rooms.broadcast(conn.room)
        finally:
            beat.cancel()
            if conn:
                self.rooms.disconnect(conn)

    async def heartbeat(self, ws):
        while True:
            await asyncio.sleep(15)
            if not ws.alive:
                return ws.writer.transport.abort()
            ws.alive = False
            ws.frame(9)

    async def forget_attempts(self):
        while True:
            await asyncio.sleep(60)
            self.attempts.clear()

    @staticmethod
    def trouble(loop, context):
        # Windows reports every browser that hangs up abruptly. That is normal, not a fault.
        if not isinstance(context.get("exception"), (ConnectionResetError, ConnectionAbortedError)):
            loop.default_exception_handler(context)

    async def open(self):
        asyncio.get_running_loop().set_exception_handler(self.trouble)
        server = await asyncio.start_server(self.visit, HOST, PORT)
        print("Booth open on http://localhost:%d  (Ctrl+C to close)" % PORT, flush=True)
        self.chore = asyncio.ensure_future(self.forget_attempts())
        await asyncio.gather(*(self.files.get(path) for path in ENGINE))
        if all(path in self.files.ready for path in ENGINE):
            print("Cutouts are ready.", flush=True)
        async with server:
            await server.serve_forever()


#ASSETS#

if __name__ == "__main__":
    try:
        asyncio.run(Booth().open())
    except KeyboardInterrupt:
        print("Booth closed.")
    except OSError as err:
        sys.exit("Could not open the booth on port %d: %s\nSet PORT to another number and try again." % (PORT, err))
