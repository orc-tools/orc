"""Linked laptops: home Orcs reach each other over Wi-Fi.

Each laptop owns a self-signed TLS identity made once with `openssl`. Linking
gives each laptop the other's certificate; afterwards every connection is
mutual TLS pinned to exactly that certificate. A laptop holds one link per
other laptop.

Two ways swap the certificates. With a pairing code, the code the other
laptop shows is mixed into an HMAC over both fingerprints and both names, so
a machine sitting between the laptops cannot complete it without the code.
Between laptops signed in to the same Orc Connect account, Connect lists each
one's certificate, so they link with no code as soon as one sees the other on
the network. Being on the same network never earns trust by itself.

The link listener speaks a few JSON endpoints plus CONNECT, which tunnels a
paired laptop to this laptop's loopback Orc (or a run's worktree app). Bonjour
advertising and browsing go through macOS's `dns-sd`.

stdlib-only, like the rest of ui/.
"""

import contextlib
import hashlib
import hmac
import ipaddress
import http.client
import json
import os
import re
import secrets
import select
import shutil
import signal
import socket
import ssl
import subprocess
import tempfile
import threading
import time
import weakref
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

LINK_PORT = 4177
SERVICE = "_orc-link._tcp"
CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
CODE_LENGTH = 6
CODE_TTL = 10 * 60
MAX_FAILED_ATTEMPTS = 5
MAX_BODY = 64 * 1024
NAME_LIMIT = 40
TUNNEL_IDLE = 3600
# How a status names a linked laptop: the start of its certificate
# fingerprint, which is also what its Bonjour advert carries.
ID_LENGTH = 16
SNI_SUFFIX = ".orc-link"
NAMED_P256 = bytes.fromhex("06082a8648ce3d030107")  # the curve's OID, DER encoded
VIA_CODE, VIA_CONNECT, VIA_GITHUB = "code", "connect", "github"
# Where state.json keeps the certificates each kind of account vouches for.
# GitHub is the sign-in through a personal Worker, from before Orc Connect.
ACCOUNT_KEYS = {VIA_CONNECT: "connect", VIA_GITHUB: "account"}
CODE_PEER_UNTRUSTED = "peer_untrusted"


# Tell older peers that this Mac refuses relayed phones. Each Mac approves its own devices.
PHONE_CAPABILITY = "phoneVia"
DRAFT_ATTACHMENTS_CAPABILITY = "draftAttachments"
DATA_KEY_CAPABILITY = "dataKey"
# Chats on a linked computer can control the runs they opened here
# (ui/linked_control.py). The number is the protocol this Orc speaks.
RUN_CONTROL_CAPABILITY = "runControls"
RUN_CONTROL_PROTOCOL = 1


class LinkError(Exception):
    def __init__(self, status, message, **data):
        super().__init__(message)
        self.status = status
        self.data = data


def clean_name(value):
    name = " ".join(str(value or "").split())[:NAME_LIMIT]
    if not name:
        raise LinkError(400, "Name both laptops.")
    return name


def fingerprint(pem):
    return hashlib.sha256(ssl.PEM_cert_to_DER_cert(pem)).hexdigest()


def names_curve(pem):
    """Whether a certificate names its P-256 curve instead of spelling the numbers out."""
    return NAMED_P256 in ssl.PEM_cert_to_DER_cert(pem)


def create_identity(cert, key, openssl=None):
    """Write a self-signed P-256 certificate and its key.

    macOS's LibreSSL spells the curve out unless told to name it, and Apple's
    TLS refuses such a certificate, so no iPhone could connect.
    """
    tool = openssl or shutil.which("openssl") or "/usr/bin/openssl"
    os.makedirs(os.path.dirname(cert), mode=0o700, exist_ok=True)
    # A half-written pair never takes the real names.
    new_cert, new_key = cert + ".new", key + ".new"
    subprocess.run(
        [tool, "req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1",
         "-pkeyopt", "ec_param_enc:named_curve",
         "-nodes", "-keyout", new_key, "-out", new_cert, "-days", "3650", "-subj", "/CN=orc-link",
         "-addext", "basicConstraints=critical,CA:TRUE",
         "-addext", "keyUsage=critical,digitalSignature,keyCertSign"],
        check=True, capture_output=True, timeout=30)
    os.chmod(new_key, 0o600)
    os.replace(new_key, key)
    os.replace(new_cert, cert)


def peer_id(found):
    return found[:ID_LENGTH]


def pairing_mac(code, requester_fp, host_fp, requester_name, host_name):
    message = "orc-link-v1|%s|%s|%s|%s" % (requester_fp, host_fp, requester_name, host_name)
    return hmac.new(code.upper().encode(), message.encode(), hashlib.sha256).hexdigest()


def parse_browse(output):
    """Services from `dns-sd -Z` zone output: {instance: {name, host, port, fp}}."""
    found = {}
    for line in output.splitlines():
        match = re.match(r"^(\S+)\.%s\s+(SRV|TXT)\s+(.*)$" % re.escape(SERVICE), line.strip())
        if not match:
            continue
        instance = match[1].replace("\\032", " ")
        entry = found.setdefault(instance, {"name": instance, "host": None, "port": None, "fp": None})
        if match[2] == "SRV":
            parts = match[3].split()
            if len(parts) >= 4 and parts[2].isdigit():
                entry["port"], entry["host"] = int(parts[2]), parts[3].rstrip(".")
        else:
            for key, value in re.findall(r'"([a-z]+)=([^"]*)"', match[3]):
                if key == "fp":
                    entry["fp"] = value
    return [entry for entry in found.values() if entry["host"] and entry["port"]]


def parse_avahi(output):
    found = {}
    for line in output.splitlines():
        fields = line.split(";", 9)
        if len(fields) != 10 or fields[0] != "=" or fields[2] != "IPv4" or fields[4] != SERVICE:
            continue
        _, _, _, instance, _, _, _, address, port, txt = fields
        match = re.search(r'"fp=([0-9a-f]{16})"', txt)
        try:
            host = str(ipaddress.IPv4Address(address))
            port = int(port)
        except ValueError:
            continue
        if match and 0 < port < 65536:
            escaped = re.sub(rb"\\([0-9]{3})", lambda m: bytes([int(m[1])]) if int(m[1]) < 256 else m[0],
                             instance.encode())
            name = escaped.decode("utf-8", errors="replace")
            found.setdefault(match[1], {"name": name, "host": host, "port": port, "fp": match[1]})
    return list(found.values())


def _write_private(path, text):
    fd, tmp = tempfile.mkstemp(dir=os.path.dirname(path), prefix=".link-")
    try:
        with os.fdopen(fd, "w") as stream:
            stream.write(text)
        os.chmod(tmp, 0o600)
        os.replace(tmp, path)
    finally:
        if os.path.exists(tmp):
            os.unlink(tmp)


def _send_all(sock, data):
    view = memoryview(data)
    while view:
        try:
            sent = sock.send(view)
        except (ssl.SSLWantWriteError, ssl.SSLWantReadError, BlockingIOError):
            select.select([], [sock], [], 5)
            continue
        view = view[sent:]


def pipe(a, b, idle=TUNNEL_IDLE):
    """Copy bytes both ways until either side closes. One thread drives both
    directions so an SSL object never reads and writes from two threads."""
    sockets = (a, b)
    for sock in sockets:
        sock.setblocking(False)
    try:
        while True:
            ready = [s for s in sockets if isinstance(s, ssl.SSLSocket) and s.pending()]
            if not ready:
                ready, _, _ = select.select(sockets, [], [], idle)
                if not ready:
                    return
            for sock in ready:
                try:
                    data = sock.recv(65536)
                except (ssl.SSLWantReadError, ssl.SSLWantWriteError, BlockingIOError):
                    continue
                if not data:
                    return
                _send_all(b if sock is a else a, data)
    except OSError:
        return
    finally:
        for sock in sockets:
            try:
                sock.close()
            except OSError:
                pass


def _is_peer_record(value):
    return (isinstance(value, dict) and bool(value.get("cert"))
            and isinstance(value.get("fingerprint"), str))


def _fold_legacy(data):
    """state.json written while a laptop held one link kept it as `peer`,
    with `lastSeen` beside it."""
    data.pop("localOnly", None)
    peers = [peer for peer in data.get("peers") or [] if _is_peer_record(peer)]
    legacy, seen = data.pop("peer", None), data.pop("lastSeen", None)
    if _is_peer_record(legacy) and not any(peer["fingerprint"] == legacy["fingerprint"] for peer in peers):
        peers.append({"lastSeen": seen, **legacy} if seen is not None else dict(legacy))
    data["peers"] = peers
    return data


def _unique_name(wanted, taken):
    taken = {name.lower() for name in taken if name}
    name, count = wanted, 1
    while name.lower() in taken:
        count += 1
        suffix = " %d" % count
        name = wanted[:NAME_LIMIT - len(suffix)] + suffix
    return name


def _address(sock, fallback=None):
    """Where a socket is connected. A laptop that refuses this one hangs up
    right after the handshake, and a reset socket has no peer name to give."""
    try:
        return sock.getpeername()[0]
    except OSError:
        return fallback


def _file_sig(path):
    """(mtime_ns, size, ino) for cache invalidation, or None when missing."""
    try:
        st = os.stat(path)
    except OSError:
        return None
    return (st.st_mtime_ns, st.st_size, st.st_ino)


def _set_nodelay(sock):
    """Disable Nagle's algorithm on link sockets to avoid delayed-ACK stalls."""
    try:
        sock.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
    except OSError:
        pass


def _peer_rejected_cert(exc):
    """Whether the other laptop sent a TLS alert refusing this laptop's
    client certificate, rather than this laptop rejecting theirs."""
    if not isinstance(exc, ssl.SSLError) or isinstance(exc, ssl.SSLCertVerificationError):
        return False
    reason = (getattr(exc, "reason", None) or str(exc)).upper()
    return any(tag in reason for tag in (
        "UNKNOWN_CA", "UNKNOWN CA",
        "BAD_CERTIFICATE", "BAD CERTIFICATE",
        "CERTIFICATE_UNKNOWN", "CERTIFICATE UNKNOWN",
    ))


class PeerHandle:
    """One linked laptop, with the calls a view of it makes."""

    def __init__(self, link, fingerprint):
        self.link = link
        self.fingerprint = fingerprint

    @property
    def id(self):
        return peer_id(self.fingerprint)

    def peer(self):
        return self.link.peer(self.fingerprint)

    def own_name(self):
        return self.link.own_name()

    @property
    def online(self):
        return self.link.is_online(self.fingerprint)

    @online.setter
    def online(self, value):
        self.link.set_live(self.fingerprint, online=bool(value))

    @property
    def peer_hello(self):
        return self.link.hello_of(self.fingerprint)

    @peer_hello.setter
    def peer_hello(self, value):
        self.link.set_live(self.fingerprint, hello=value)

    def open_tunnel(self, port=None, timeout=5):
        return self.link.open_tunnel(port, timeout, fingerprint=self.fingerprint)

    def orc_request(self, method, path, body=None, timeout=15, headers=None):
        return self.link.orc_request(method, path, body, timeout, fingerprint=self.fingerprint, headers=headers)

    def heartbeat(self):
        return self.link.heartbeat(self.fingerprint)


ADVERTISERS = ("dns-sd", "avahi-publish-service")


def list_processes():
    """(pid, ppid, argv) for this user's processes, from `ps`."""
    try:
        output = subprocess.run(["ps", "-axo", "pid=,ppid=,command="], capture_output=True,
                                text=True, errors="replace", timeout=5).stdout
    except (OSError, subprocess.SubprocessError):
        return []
    rows = []
    for line in output.splitlines():
        parts = line.split(None, 2)
        if len(parts) == 3 and parts[0].isdigit() and parts[1].isdigit():
            rows.append((int(parts[0]), int(parts[1]), parts[2].split()))
    return rows


def orphan_adverts(processes, port, fp):
    """Pids of adverts an earlier Orc on this port left behind.

    A server killed without running its cleanup leaves its `dns-sd -R`
    child running under launchd (ppid 1), still advertising. Only those
    whose port and fingerprint are this Orc's own match: another live
    Orc's advert has its server as parent, and one on another port
    (ORC_LINK_PORT) belongs to someone else."""
    wanted = "fp=%s" % fp
    return [pid for pid, ppid, argv in processes
            if ppid == 1 and argv and os.path.basename(argv[0]) in ADVERTISERS
            and SERVICE in argv and str(port) in argv and wanted in argv]


class Link:
    """This laptop's half of every link: identity, pairing, listener, tunnels.

    A call that names no fingerprint means the first linked laptop."""

    def __init__(self, directory, orc_port, version=lambda: None, tunnel_ports=lambda: (),
                 on_forget=lambda reason, peer: 0, openssl=None, link_port=LINK_PORT, dns_sd="dns-sd",
                 checkout=lambda: None, remote_url=lambda: None, on_nudge=lambda: None,
                 processes=list_processes, appearance=lambda: None, headless=lambda: False,
                 mcp_enabled=lambda: False):
        self.dir = directory
        self.orc_port = orc_port
        self.link_port = link_port
        self.version = version
        self.appearance = appearance
        self.headless = headless
        self.mcp_enabled = mcp_enabled
        self.checkout = checkout
        self.remote_url = remote_url
        self.tunnel_ports = tunnel_ports
        self.on_forget = on_forget
        self.on_nudge = on_nudge
        self.openssl = openssl
        self.dns_sd = dns_sd
        self.processes = processes
        self._swept = False
        self._lock = threading.RLock()
        self._incoming = None
        self._live = {}
        self._tunnels = {}
        self._outgoing = {}
        self._state_version = 0
        self._identity_cache = None
        self._fp_cache = None
        self._server_tls_cache = None
        self._client_tls_cache = {}
        self.server = None
        self.error = None
        self._advert = None

    # ---------- state ----------

    def _path(self, name):
        return os.path.join(self.dir, name)

    def state(self):
        try:
            with open(self._path("state.json")) as stream:
                data = json.load(stream)
        except (OSError, ValueError):
            data = {}
        return _fold_legacy(data if isinstance(data, dict) else {})

    def _save(self, data):
        os.makedirs(self.dir, mode=0o700, exist_ok=True)
        _write_private(self._path("state.json"), json.dumps(data, indent=2) + "\n")
        with self._lock:
            self._state_version += 1

    def _update(self, **fields):
        with self._lock:
            data = self.state()
            data.update(fields)
            self._save(data)
            return data

    def peers(self):
        return self.state()["peers"]

    def peer(self, fingerprint=None):
        peers = self.peers()
        if fingerprint is None:
            return peers[0] if peers else None
        return next((peer for peer in peers if peer["fingerprint"] == fingerprint), None)

    def find(self, wanted):
        """The linked laptop a status `id` names."""
        if not isinstance(wanted, str) or len(wanted) < ID_LENGTH:
            return None
        return next((peer for peer in self.peers() if peer["fingerprint"].startswith(wanted)), None)

    def of(self, fingerprint):
        return PeerHandle(self, fingerprint)

    def handles(self):
        return [self.of(peer["fingerprint"]) for peer in self.peers()]

    def update_peer(self, fingerprint, **fields):
        with self._lock:
            data = self.state()
            for peer in data["peers"]:
                if peer["fingerprint"] == fingerprint:
                    peer.update(fields)
                    self._save(data)
                    return peer
        return None

    def is_online(self, fingerprint):
        return bool(self._live.get(fingerprint, {}).get("online"))

    def hello_of(self, fingerprint):
        return self._live.get(fingerprint, {}).get("hello")

    def set_live(self, fingerprint, **fields):
        if fingerprint:
            self._live.setdefault(fingerprint, {"online": False, "hello": None}).update(fields)

    def _first(self):
        return (self.peer() or {}).get("fingerprint")

    @property
    def online(self):
        return self.is_online(self._first())

    @online.setter
    def online(self, value):
        self.set_live(self._first(), online=bool(value))

    @property
    def peer_hello(self):
        return self.hello_of(self._first())

    @peer_hello.setter
    def peer_hello(self, value):
        self.set_live(self._first(), hello=value)

    def enabled(self):
        """On by choice, or because this laptop is signed in to Orc Connect
        and nobody turned linking off here."""
        data = self.state()
        return data.get("enabled") is True or ("enabled" not in data and isinstance(data.get("connect"), dict))

    def turned_off(self):
        return self.state().get("enabled") is False

    def own_name(self):
        """What this laptop is called in Orc: the name its owner gave it, if any."""
        return self.state().get("alias") or self.self_name()

    def self_name(self):
        return self.state().get("selfName") or socket.gethostname().split(".")[0]

    # ---------- identity ----------

    def identity(self):
        """(cert path, key path, cert PEM), made on first use."""
        cert, key = self._path("identity.crt"), self._path("identity.key")
        with self._lock:
            cert_sig, key_sig = _file_sig(cert), _file_sig(key)
            if (self._identity_cache is not None
                    and cert_sig is not None and key_sig is not None
                    and self._identity_cache[:2] == (cert_sig, key_sig)):
                return self._identity_cache[2:]
            if not (cert_sig is not None and key_sig is not None):
                create_identity(cert, key, self.openssl)
                cert_sig, key_sig = _file_sig(cert), _file_sig(key)
            with open(cert) as stream:
                pem = stream.read()
            self._identity_cache = (cert_sig, key_sig, cert, key, pem)
            self._fp_cache = None
            self._server_tls_cache = None
            self._client_tls_cache.clear()
            return cert, key, pem

    def existing_peer_id(self):
        """This computer's peer ID when an identity cert already exists, else None.
        Never generates a cert."""
        with self._lock:
            if self._fp_cache is not None:
                return peer_id(self._fp_cache[1])
        cert = self._path("identity.crt")
        if not os.path.isfile(cert):
            return None
        try:
            with open(cert) as stream:
                pem = stream.read()
            fp = fingerprint(pem)
        except (OSError, ValueError):
            return None
        with self._lock:
            self._fp_cache = (pem, fp)
        return peer_id(fp)

    def own_fingerprint(self):
        pem = self.identity()[2]
        with self._lock:
            if self._fp_cache is not None and self._fp_cache[0] == pem:
                return self._fp_cache[1]
        fp = fingerprint(pem)
        with self._lock:
            self._fp_cache = (pem, fp)
        return fp

    # ---------- TLS ----------

    def _server_context(self):
        cert, key, _ = self.identity()
        cert_sig, key_sig = _file_sig(cert), _file_sig(key)
        state_sig = _file_sig(self._path("state.json"))
        with self._lock:
            fast_key = (self._state_version, state_sig, cert, key, cert_sig, key_sig)
            if self._server_tls_cache is not None and self._server_tls_cache[0] == fast_key:
                return self._server_tls_cache[2]

        data = self.state()
        pems = {entry["fingerprint"]: entry["cert"] for entry in [*self.trusted(data), *data["peers"]]}
        pems_key = (cert, key, cert_sig, key_sig, tuple(sorted(pems.items())))

        with self._lock:
            if self._server_tls_cache is not None and self._server_tls_cache[1] == pems_key:
                _, _, base_context, sni_contexts = self._server_tls_cache
                self._server_tls_cache = (fast_key, pems_key, base_context, sni_contexts)
                return base_context

        def trusting(certs):
            context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
            context.minimum_version = ssl.TLSVersion.TLSv1_2
            context.load_cert_chain(cert, key)
            context.verify_mode = ssl.CERT_OPTIONAL
            # Every identity is CN=orc-link, and OpenSSL picks a trust anchor
            # by name alone. An Orc from before SNI_SUFFIX names no anchor, so
            # this has the verifier fall back to an exact certificate match.
            context.verify_flags |= getattr(ssl, "VERIFY_X509_PARTIAL_CHAIN", 0)
            for pem in certs:
                try:
                    context.load_verify_locations(cadata=pem)
                except (ssl.SSLError, ValueError):
                    pass
            return context

        sni_contexts = {}
        sni_lock = threading.Lock()

        def trust_the_named_caller(sock, name, _context):
            caller = (name or "")[:-len(SNI_SUFFIX)] if (name or "").endswith(SNI_SUFFIX) else ""
            if len(caller) != ID_LENGTH:
                return
            with sni_lock:
                cached = sni_contexts.get(caller)
                if cached is not None:
                    sock.context = cached
                    return
            named = [pem for found, pem in pems.items() if found.startswith(caller)]
            if not named:
                return
            ctx = trusting(named)
            with sni_lock:
                cached = sni_contexts.setdefault(caller, ctx)
            sock.context = cached

        base_context = trusting(pems.values())
        base_context.sni_callback = trust_the_named_caller
        with self._lock:
            self._server_tls_cache = (fast_key, pems_key, base_context, sni_contexts)
        return base_context

    def _client_context(self, pinned, show_own=True):
        if not pinned:
            context = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
            context.minimum_version = ssl.TLSVersion.TLSv1_2
            context.check_hostname = False
            context.verify_mode = ssl.CERT_NONE
            return context

        own_key = None
        if show_own:
            cert, key, _ = self.identity()
            own_key = (cert, key, _file_sig(cert), _file_sig(key))
        cache_key = (pinned["cert"], bool(show_own), own_key)
        with self._lock:
            cached = self._client_tls_cache.get(cache_key)
            if cached is not None:
                return cached

        context = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
        context.minimum_version = ssl.TLSVersion.TLSv1_2
        context.check_hostname = False
        context.verify_mode = ssl.CERT_REQUIRED
        context.load_verify_locations(cadata=pinned["cert"])
        if own_key is not None:
            context.load_cert_chain(own_key[0], own_key[1])
        with self._lock:
            if len(self._client_tls_cache) >= 64:
                self._client_tls_cache.clear()
            return self._client_tls_cache.setdefault(cache_key, context)

    def _sni_name(self, pinned):
        """Says which certificate this laptop is about to show, so the other
        laptop checks it against that one certificate."""
        return peer_id(self.own_fingerprint()) + SNI_SUFFIX if pinned else None

    def _dial(self, hosts, port, pinned, timeout, show_own=True):
        """A TLS socket to the first host that answers. With `pinned`, the
        other laptop must show that certificate, and sees this laptop's
        unless `show_own` is off. A LinkError's `reached` says a laptop
        answered at all, as opposed to none being there."""
        last, reached, cert_rejected = None, False, False
        pending = list(hosts)
        retried = False
        while pending:
            host = pending.pop(0)
            if not host:
                continue
            try:
                raw = socket.create_connection((host, port), timeout=timeout)
            except OSError as exc:
                last = exc
                continue
            _set_nodelay(raw)
            reached = True
            try:
                tls = self._client_context(pinned, show_own).wrap_socket(
                    raw, server_hostname=self._sni_name(pinned and show_own))
            except (OSError, ssl.SSLError) as exc:
                raw.close()
                last = exc
                if pinned and show_own and _peer_rejected_cert(exc):
                    cert_rejected = True
                elif pinned and not retried and isinstance(exc, ssl.SSLEOFError):
                    # The handshake ended before any request bytes were sent.
                    # Redial once with the same pin before marking the peer offline.
                    pending.insert(0, host)
                    retried = True
                continue
            seen = hashlib.sha256(tls.getpeercert(binary_form=True)).hexdigest()
            if pinned and seen != pinned["fingerprint"]:
                tls.close()
                raise LinkError(502, "The other laptop's identity changed. Unlink and pair again.")
            if pinned:
                self.remember_peer_address(seen, _address(tls))
            return tls, seen
        raise LinkError(503, "Can't reach the other laptop%s." % (": %s" % last if last else ""),
                        reached=reached, cert_rejected=cert_rejected)

    def _peer_hosts(self, peer):
        return [peer.get("host"), peer.get("mdnsHost")]

    def remember_peer_address(self, caller_fp, address):
        """Keep the address a linked laptop was last reached at. The laptop
        that showed the pairing code has no .local name for the other one, so
        without this a DHCP move after pairing makes it look asleep forever."""
        if not (caller_fp and address):
            return
        with self._lock:
            data = self.state()
            for peer in data["peers"]:
                if hmac.compare_digest(caller_fp, peer["fingerprint"]):
                    if peer.get("host") != address:
                        peer["host"] = address
                        self._save(data)
                    return

    def _call(self, sock, method, path, body=None, timeout=5):
        conn = http.client.HTTPConnection("orc-link", timeout=timeout)
        conn.sock = sock
        payload = None if body is None else json.dumps(body).encode()
        headers = {"Content-Type": "application/json"} if payload is not None else {}
        try:
            conn.request(method, path, payload, headers)
            response = conn.getresponse()
            raw = response.read(MAX_BODY + 1)
        except (OSError, http.client.HTTPException) as exc:
            raise LinkError(503, "The other laptop stopped answering: %s" % exc,
                            reached=True, cert_rejected=_peer_rejected_cert(exc))
        finally:
            conn.close()
        try:
            data = json.loads(raw or b"{}")
        except ValueError:
            data = {}
        if response.status >= 400:
            raise LinkError(response.status, data.get("error") or "The other laptop refused (%d)." % response.status,
                            declined=data.get("declined") is True, reached=True)
        return data

    def _taken_names(self, data, apart_from=None):
        return [data.get("selfName") or self.self_name(), data.get("alias") or ""] + [
            name for peer in data["peers"] if peer["fingerprint"] != apart_from
            for name in (peer["name"], peer.get("alias") or "")]

    # ---------- pairing (the laptop typing the code) ----------

    def request_code(self, host, port, my_name):
        """Have the Orc at an address show a code. Returns what that Orc is called."""
        name = clean_name(my_name)
        other = self._call(self._dial([host], port, None, 5)[0], "GET", "/hello").get("name")
        self._call(self._dial([host], port, None, 5)[0], "POST", "/pair/request", {"name": name})
        return clean_name(other or host)

    def confirm(self, host, port, code, my_name, peer_name):
        my_name, peer_name = clean_name(my_name), clean_name(peer_name)
        if my_name.lower() == peer_name.lower():
            raise LinkError(400, "Give the two laptops different names.")
        code = "".join(str(code or "").split()).upper()
        _, _, my_cert = self.identity()
        sock, host_fp = self._dial([host], port, None, 5)
        if any(peer["name"].lower() == peer_name.lower() and peer["fingerprint"] != host_fp for peer in self.peers()):
            sock.close()
            raise LinkError(409, "Another linked laptop is already called %s." % peer_name)
        address = _address(sock, host)
        reply = self._call(sock, "POST", "/pair/confirm", {
            "cert": my_cert, "name": my_name, "peerName": peer_name, "orcPort": self.orc_port,
            "linkPort": self.link_port,
            "mac": pairing_mac(code, fingerprint(my_cert), host_fp, my_name, peer_name)})
        cert = reply.get("cert")
        if not isinstance(cert, str) or fingerprint(cert) != host_fp:
            raise LinkError(502, "The other laptop answered with a different identity.")
        peer = {"name": peer_name, "host": address, "mdnsHost": host if host != address else None,
                "port": port, "cert": cert, "fingerprint": host_fp,
                "orcPort": int(reply.get("orcPort") or self.orc_port), "pairedAt": time.time(), "via": VIA_CODE}
        self._keep(peer, selfName=my_name)
        return peer

    def _keep(self, peer, **fields):
        """Save a newly linked laptop over any earlier link with it."""
        with self._lock:
            data = self.state()
            known = next((p for p in data["peers"] if p["fingerprint"] == peer["fingerprint"]), None)
            if known and known.get("alias"):
                peer["alias"] = known["alias"]
            data["peers"] = [other for other in data["peers"] if other["fingerprint"] != peer["fingerprint"]] + [peer]
            data["declined"] = [fp for fp in data.get("declined") or [] if fp != peer["fingerprint"]]
            data.update(fields, enabled=True)
            self._save(data)
        self.set_live(peer["fingerprint"], online=True)
        self.restart_advert()

    # ---------- pairing (the laptop showing the code) ----------

    def start_pairing(self, requester, address, now=None):
        now = time.time() if now is None else now
        code = "".join(secrets.choice(CODE_ALPHABET) for _ in range(CODE_LENGTH))
        with self._lock:
            self._incoming = {"from": clean_name(requester), "address": address, "code": code,
                              "expiresAt": now + CODE_TTL, "failures": 0}
        return {"ok": True}

    def incoming(self, now=None):
        now = time.time() if now is None else now
        with self._lock:
            pending = self._incoming
            if pending and pending["expiresAt"] > now:
                return {"from": pending["from"], "code": pending["code"], "expiresAt": pending["expiresAt"]}
            self._incoming = None
        return None

    def cancel_incoming(self):
        with self._lock:
            self._incoming = None

    def accept_pairing(self, data, address, now=None):
        now = time.time() if now is None else now
        with self._lock:
            pending = self._incoming
            if not pending or pending["expiresAt"] <= now:
                raise LinkError(410, "No pairing code is waiting. Ask for a new one.")
            try:
                cert = data["cert"]
                requester_fp = fingerprint(cert)
                name, own_name = clean_name(data["name"]), clean_name(data["peerName"])
                orc_port, link_port = int(data["orcPort"]), int(data["linkPort"])
            except (KeyError, TypeError, ValueError):
                raise LinkError(400, "The pairing request was malformed.")
            expected = pairing_mac(pending["code"], requester_fp, self.own_fingerprint(), name, own_name)
            if not hmac.compare_digest(expected, str(data.get("mac") or "")):
                pending["failures"] += 1
                if pending["failures"] >= MAX_FAILED_ATTEMPTS:
                    self._incoming = None
                raise LinkError(403, "That code didn't match.")
            self._incoming = None
            state = self.state()
            # The first laptop to pair names this one; later ones keep that name.
            own_name = own_name if not state["peers"] else state.get("selfName") or own_name
            peer = {"name": _unique_name(name, self._taken_names(state, requester_fp)), "host": address,
                    "mdnsHost": None, "port": link_port, "cert": cert, "fingerprint": requester_fp,
                    "orcPort": orc_port, "pairedAt": now, "via": VIA_CODE}
            self._keep(peer, selfName=own_name)
        return {"cert": self.identity()[2], "name": own_name, "orcPort": self.orc_port}

    # ---------- laptops on the same account ----------

    def trusted(self, data=None):
        """The laptops this laptop's accounts last listed, each with the kind
        of account that vouches for it as `via`."""
        data = self.state() if data is None else data
        found = {}
        for via, key in ACCOUNT_KEYS.items():
            account = data.get(key)
            for machine in (account.get("machines") if isinstance(account, dict) else None) or []:
                if _is_peer_record(machine):
                    found.setdefault(machine["fingerprint"], {**machine, "via": via})
        return list(found.values())

    def set_account(self, account, via=VIA_CONNECT):
        """Say which account this laptop is signed in to, or None. Trust that
        came from any other account ends here, before its list is fetched."""
        key = ACCOUNT_KEYS[via]
        with self._lock:
            data = self.state()
            saved = data.get(key) if isinstance(data.get(key), dict) else None
            if account is None:
                if key not in data:
                    return
                del data[key]
            elif saved and saved.get("id") == account:
                return
            else:
                # A list saved before accounts were named belongs to this one.
                kept = saved.get("machines") or [] if saved and "id" not in saved else []
                data[key] = {"id": account, "machines": kept}
            self._save(data)
        self._drop_unvouched()

    def _drop_unvouched(self):
        """Forget the laptops linked through an account that no account lists
        any more. Links made with a pairing code stay."""
        with self._lock:
            data = self.state()
            vouched = {machine["fingerprint"]: machine["via"] for machine in self.trusted(data)}
            linked = [peer for peer in data["peers"] if peer.get("via") in ACCOUNT_KEYS]
            gone = [peer["fingerprint"] for peer in linked if peer["fingerprint"] not in vouched]
            moved = [peer for peer in linked if vouched.get(peer["fingerprint"], peer["via"]) != peer["via"]]
            for peer in moved:
                peer["via"] = vouched[peer["fingerprint"]]
            if moved:
                self._save(data)
        for found in gone:
            self.forget("it is no longer signed in to your account", found)

    def set_trusted(self, machines, via=VIA_CONNECT, account=None):
        """Take an account's list of its laptops, or None once this laptop is
        signed out. A laptop linked through an account that the list no
        longer names is forgotten. Unlinking by hand outlasts the list, so a
        laptop that signs out and back in stays unlinked. `account` is whose
        list it is: one that arrives after that account signed out is dropped."""
        if machines is None:
            return self.set_account(None, via)
        own = self.own_fingerprint()
        kept = []
        for machine in machines or []:
            try:
                found = fingerprint(machine["cert"])
            except (KeyError, TypeError, ValueError):
                continue
            if found != own and all(found != other["fingerprint"] for other in kept):
                kept.append({"machineId": machine.get("machineId"), "cert": machine["cert"], "fingerprint": found,
                             "name": " ".join(str(machine.get("name") or "").split())[:NAME_LIMIT]})
        key = ACCOUNT_KEYS[via]
        with self._lock:
            data = self.state()
            saved = data.get(key) if isinstance(data.get(key), dict) else {}
            if account is not None and saved.get("id") != account:
                return []
            if saved.get("machines") != kept:
                data[key] = {**saved, "machines": kept}
                self._save(data)
        self._drop_unvouched()
        return kept

    def _trusted_machine(self, found, data=None):
        if not isinstance(found, str) or len(found) < ID_LENGTH:
            return None
        return next((machine for machine in self.trusted(data) if machine["fingerprint"].startswith(found)), None)

    def candidates(self, found):
        """Orcs seen on this network that an account vouches for, are not
        linked yet, and were not unlinked by hand."""
        data = self.state()
        skip = {peer["fingerprint"] for peer in data["peers"]} | set(data.get("declined") or [])
        wanted = {peer_id(machine["fingerprint"]): machine["fingerprint"]
                  for machine in self.trusted(data) if machine["fingerprint"] not in skip}
        return [{**entry, "fingerprint": wanted[entry["fp"]]} for entry in found if entry.get("fp") in wanted]

    def wants_account_peers(self):
        data = self.state()
        skip = {peer["fingerprint"] for peer in data["peers"]} | set(data.get("declined") or [])
        return any(machine["fingerprint"] not in skip for machine in self.trusted(data))

    def wants_browse(self):
        """Whether a look at the network could link or find a laptop."""
        return self.wants_account_peers() or any(not self.is_online(peer["fingerprint"]) for peer in self.peers())

    def find_moved(self, found):
        """Try linked laptops that stopped answering at the address they
        advertise now, so two that both changed network find each other. The
        advert is only a hint: the pinned certificate decides."""
        for peer in self.peers():
            for entry in found:
                if (entry.get("fp") != peer_id(peer["fingerprint"]) or self.is_online(peer["fingerprint"])
                        or entry["port"] == peer["port"] and entry["host"] in self._peer_hosts(peer)):
                    continue
                try:
                    sock, _ = self._dial([entry["host"]], entry["port"], peer, 3)
                except (LinkError, OSError):
                    continue
                address = _address(sock)
                sock.close()
                self.update_peer(peer["fingerprint"], port=entry["port"],
                                 **({"mdnsHost": entry["host"]} if entry["host"] != address else {}))
                break

    def link_account(self, host, port, found, asked=False):
        """Link with a laptop an account vouches for. `asked` says the
        user chose it, which also lifts an earlier unlink on both laptops."""
        machine = self._trusted_machine(found)
        if not machine:
            raise LinkError(403, "That laptop isn't signed in to your account.")
        theirs = machine["fingerprint"]
        if self.peer(theirs):
            raise LinkError(409, "That laptop is already linked.")
        if theirs in (self.state().get("declined") or []) and not asked:
            raise LinkError(409, "That laptop was unlinked here.")
        try:
            sock, _ = self._dial([host], port, machine, 5)
            address = _address(sock, host)
            reply = self._call(sock, "POST", "/pair/account", {
                "name": self.self_name(), "linkPort": self.link_port, "orcPort": self.orc_port,
                "asked": bool(asked)})
        except LinkError as exc:
            if exc.data.get("declined"):
                self._decline(theirs)
            elif exc.data.get("reached"):
                nudged = self._nudge(host, port)
                if exc.data.get("cert_rejected") or exc.status == 403 or (exc.status == 503 and nudged):
                    name = machine.get("name") or "The other laptop"
                    raise LinkError(
                        403,
                        "%s doesn't recognize this laptop's sign-in yet. Check that %s is signed in to Orc "
                        "Connect with the same account, try again in a few seconds, or pair with a code instead."
                        % (name, name),
                        reached=True,
                        code=CODE_PEER_UNTRUSTED,
                    ) from exc
            raise
        return self._adopt(machine, reply.get("name") or machine["name"], address,
                           host if host != address else None, port, reply.get("orcPort"), asked)

    def _nudge(self, host, port):
        """Ask a laptop that doesn't know this one yet to look at its account
        again, so it need not wait for its own next look."""
        try:
            sock, _ = self._dial([host], port, None, 3)
            self._call(sock, "POST", "/account/nudge", {}, timeout=3)
            return True
        except (LinkError, ssl.SSLError, OSError):
            return False

    def _decline(self, found):
        with self._lock:
            data = self.state()
            if found not in (data.get("declined") or []):
                data["declined"] = [*(data.get("declined") or []), found]
                self._save(data)

    def _adopt(self, machine, name, host, mdns_host, port, orc_port, asked):
        theirs = machine["fingerprint"]
        with self._lock:
            data = self.state()
            known = next((peer for peer in data["peers"] if peer["fingerprint"] == theirs), None)
            try:
                wanted = clean_name(name or machine.get("name") or "Laptop")
            except LinkError:
                wanted = "Laptop"
            peer = {"name": _unique_name(wanted, self._taken_names(data, theirs)), "host": host,
                    "mdnsHost": mdns_host, "port": int(port), "cert": machine["cert"], "fingerprint": theirs,
                    "orcPort": int(orc_port or self.orc_port), "pairedAt": time.time(),
                    "via": machine["via"], "machineId": machine.get("machineId")}
            if known:
                peer.update({key: known[key] for key in ("name", "alias", "pairedAt", "via", "viewPort", "lastSeen")
                             if key in known})
            data["peers"] = [other for other in data["peers"] if other["fingerprint"] != theirs] + [peer]
            if asked:
                data["declined"] = [found for found in data.get("declined") or [] if found != theirs]
            self._save(data)
        self.set_live(theirs, online=True)
        return peer

    def accept_account(self, data, caller_fp, address):
        state = self.state()
        machine = self._trusted_machine(caller_fp, state) if caller_fp and len(caller_fp) == 64 else None
        if not machine:
            raise LinkError(403, "This laptop isn't signed in to the same account.")
        try:
            name = clean_name(data["name"])
            link_port, orc_port = int(data["linkPort"]), int(data["orcPort"])
        except (KeyError, TypeError, ValueError):
            raise LinkError(400, "The link request was malformed.")
        asked = data.get("asked") is True
        if caller_fp in (state.get("declined") or []) and not asked:
            raise LinkError(403, "%s unlinked this laptop." % self.self_name(), declined=True)
        self._adopt(machine, name, address, None, link_port, orc_port, asked)
        return {"name": self.self_name(), "orcPort": self.orc_port}

    # ---------- talking to a linked laptop ----------

    def hello(self, caller_fp=None):
        state = self.state()
        linked = bool(caller_fp and any(hmac.compare_digest(caller_fp, peer["fingerprint"])
                                        for peer in state["peers"]))
        return {"name": self.self_name(), "fingerprint": self.own_fingerprint(),
                "orcPort": self.orc_port,
                # Anyone on the network can ask, and only a linked laptop needs these.
                "version": self.version() if linked else None, "checkout": self.checkout() if linked else None,
                "linked": linked, "declined": bool(caller_fp) and caller_fp in (state.get("declined") or []),
                # A linked laptop on an older Orc opens this one's own phone
                # address from its phone badge.
                "remoteUrl": self.remote_url() if linked else None,
                **({"appearance": self.appearance(), "headless": self.headless(), "splitRuns": True,
                    "mcpOperations": self.mcp_enabled(),
                    RUN_CONTROL_CAPABILITY: RUN_CONTROL_PROTOCOL} if linked else {}),
                PHONE_CAPABILITY: False, DRAFT_ATTACHMENTS_CAPABILITY: True, DATA_KEY_CAPABILITY: True}

    def open_tunnel(self, port=None, timeout=5, fingerprint=None):
        """A pinned TLS socket already CONNECTed to `port` on a linked laptop's loopback."""
        peer = self.peer(fingerprint)
        if not peer:
            raise LinkError(409, "No laptop is linked.")
        if self.turned_off():
            raise LinkError(503, "Linked laptops are off on this computer.")
        port = peer.get("orcPort", self.orc_port) if port is None else port
        try:
            sock, _ = self._dial(self._peer_hosts(peer), peer["port"], peer, timeout)
        except LinkError as exc:
            # Until the next heartbeat, the switched window counts it as asleep
            # instead of waiting out a dial per request.
            if exc.status == 503:
                self.set_live(peer["fingerprint"], online=False)
            raise
        try:
            sock.sendall(("CONNECT 127.0.0.1:%d HTTP/1.1\r\nHost: 127.0.0.1:%d\r\n\r\n" % (port, port)).encode())
            head = bytearray()
            while True:
                sep = head.find(b"\r\n\r\n")
                if sep != -1:
                    break
                if len(head) > 4096:
                    sock.close()
                    raise LinkError(502, "The other laptop closed the tunnel.")
                chunk = sock.recv(4096)
                if not chunk:
                    sock.close()
                    raise LinkError(502, "The other laptop closed the tunnel.")
                head.extend(chunk)
            if sep > 4096:
                sock.close()
                raise LinkError(502, "The other laptop closed the tunnel.")
            header_bytes = bytes(head[:sep])
        except OSError as exc:
            sock.close()
            raise LinkError(503, "The other laptop stopped answering: %s" % exc)
        status = header_bytes.split(b" ", 2)[1:2]
        if status != [b"200"]:
            sock.close()
            raise LinkError(502, "The other laptop refused the tunnel (%s)." % header_bytes.split(b"\r\n", 1)[0].decode("latin-1"))
        sock.settimeout(None)
        with self._lock:
            if self.peer(peer["fingerprint"]) and not self.turned_off():
                self._outgoing.setdefault(peer["fingerprint"], weakref.WeakSet()).add(sock)
                return sock
        sock.close()
        raise LinkError(503, "That laptop's link ended.")

    @contextlib.contextmanager
    def orc_response(self, method, path, body=None, timeout=15, fingerprint=None, headers=None):
        """The open response to a request to a linked laptop's own Orc. `timeout`
        covers each read, so a caller can stream a reply that takes far longer.
        A LinkError with `sent` came after the request went out, so the other
        laptop may have acted on it."""
        peer = self.peer(fingerprint)
        sock = self.open_tunnel(timeout=min(timeout, 5), fingerprint=fingerprint)
        sock.settimeout(timeout)
        port = peer.get("orcPort", self.orc_port)
        conn = http.client.HTTPConnection("127.0.0.1", port, timeout=timeout)
        conn.sock = sock
        payload = None if body is None else json.dumps(body).encode()
        headers = {**(headers or {}), "Host": "127.0.0.1:%d" % port, "Origin": "http://127.0.0.1:%d" % port}
        if payload is not None:
            headers["Content-Type"] = "application/json"
        try:
            conn.request(method, path, payload, headers)
            yield conn.getresponse()
        except (OSError, http.client.HTTPException) as exc:
            raise LinkError(503, "The other laptop stopped answering: %s" % exc, sent=True)
        finally:
            conn.close()

    def orc_request(self, method, path, body=None, timeout=15, fingerprint=None, headers=None):
        """(status, parsed JSON) for a request to a linked laptop's own Orc."""
        with self.orc_response(method, path, body, timeout, fingerprint, headers) as response:
            raw = response.read()
        try:
            return response.status, json.loads(raw or b"{}")
        except ValueError:
            return response.status, {}

    def _ask_hello(self, peer):
        sock, _ = self._dial(self._peer_hosts(peer), peer["port"], peer, 3)
        return self._call(sock, "GET", "/hello", timeout=3)

    def data_key_payload(self, caller_fp):
        """Share this computer's local encryption key with a verified linked peer over mTLS."""
        peer = self.peer(caller_fp)
        if not peer:
            raise LinkError(403, "Not linked.")
        import orc_crypto
        key = orc_crypto.read_key()
        if key is None:
            return {"configured": False}
        return {
            "configured": True,
            "keyId": orc_crypto.key_id(key),
            "recoveryKey": orc_crypto.format_recovery_key(key),
        }

    def fetch_data_key(self, peer_id_or_fp):
        """Request the encryption key from a linked peer over its pinned mTLS channel."""
        peer = self.find(peer_id_or_fp)
        if not peer:
            raise LinkError(404, "That computer is not linked.")
        sock, _ = self._dial(self._peer_hosts(peer), peer["port"], peer, 5)
        return self._call(sock, "GET", "/data-key", timeout=5)

    def _ask_standing(self, peer):
        """Whether a laptop that refused this laptop's certificate still holds
        a link with it. Asked without showing a certificate; the answer is
        the other laptop's own because its certificate is still checked."""
        try:
            sock, _ = self._dial(self._peer_hosts(peer), peer["port"], peer, 3, show_own=False)
            return self._call(sock, "GET", "/standing/" + self.own_fingerprint(), timeout=3)
        except (LinkError, ssl.SSLError, OSError):
            return None

    def standing(self, caller_fp):
        state = self.state()
        return {"linked": any(caller_fp == peer["fingerprint"] for peer in state["peers"]),
                "declined": caller_fp in (state.get("declined") or [])}

    def heartbeat(self, fingerprint=None):
        """Ping a linked laptop. Returns its hello, or None while it's away.
        A laptop that no longer knows this one has unlinked, so it is
        forgotten here too."""
        peer = self.peer(fingerprint)
        if not peer or self.turned_off():
            return None
        theirs, by_account = peer["fingerprint"], peer.get("via") in ACCOUNT_KEYS
        try:
            hello = self._ask_hello(peer)
        except LinkError as exc:
            hello = self._ask_standing(peer) if exc.data.get("reached") else None
        except (ssl.SSLError, OSError):
            hello = None
        if hello and by_account and not hello.get("linked") and not hello.get("declined"):
            # It lost its half of an account link, which it takes back on request.
            try:
                sock, _ = self._dial(self._peer_hosts(peer), peer["port"], peer, 3)
                self._call(sock, "POST", "/pair/account", {
                    "name": self.self_name(), "linkPort": self.link_port, "orcPort": self.orc_port,
                    "asked": False}, timeout=3)
                hello = self._ask_hello(peer)
            except LinkError as exc:
                hello = {"linked": False, "declined": True} if exc.data.get("declined") else None
                if hello is None and exc.data.get("reached"):
                    self._nudge(peer.get("host") or peer.get("mdnsHost"), peer["port"])
            except (ssl.SSLError, OSError):
                hello = None
        if hello is None or "name" not in hello and hello.get("linked"):
            self.set_live(theirs, online=False)
            return None
        if not hello.get("linked"):
            self.forget("the other laptop unlinked", theirs, decline=by_account or hello.get("declined") is True)
            return None
        self.set_live(theirs, online=True, hello=hello)
        appearance = hello.get("appearance")
        if not (isinstance(appearance, dict) and set(appearance) == {"mode", "theme"}
                and appearance["mode"] in ("light", "dark", "system")
                and isinstance(appearance["theme"], str)
                and re.fullmatch(r"[a-z][a-z0-9-]{0,31}", appearance["theme"])):
            appearance = None
        self.update_peer(theirs, lastSeen=time.time(), appearance=appearance,
                         headless=hello.get("headless") is True)
        return hello

    def unlink(self, fingerprint=None):
        peer = self.peer(fingerprint)
        if not peer:
            raise LinkError(409, "No laptop is linked.")
        try:
            sock, _ = self._dial(self._peer_hosts(peer), peer["port"], peer, 3)
            self._call(sock, "POST", "/unlink", {}, timeout=3)
        except (LinkError, ssl.SSLError, OSError):
            pass
        # Even a link made with a code: the account would bring it straight back.
        return self.forget("unlinked here", peer["fingerprint"], decline=True)

    def forget(self, reason, fingerprint=None, decline=False):
        """Drop a linked laptop and hang up on it. `decline` keeps an account
        from linking it again until someone asks for it."""
        with self._lock:
            data = self.state()
            peer = next((peer for peer in data["peers"]
                         if fingerprint in (None, peer["fingerprint"])), None)
            if not peer:
                return {"dropped": 0, "reason": reason}
            theirs = peer["fingerprint"]
            data["peers"] = [other for other in data["peers"] if other["fingerprint"] != theirs]
            if decline and theirs not in (data.get("declined") or []):
                data["declined"] = [*(data.get("declined") or []), theirs]
            self._prune_hidden_laptops(data)
            if "sourceOrder" in data:
                data["sourceOrder"] = [key for key in data["sourceOrder"] if key != peer_id(theirs)]
            self._save(data)
        self._live.pop(theirs, None)
        self._hang_up(theirs)
        return {"dropped": self.on_forget(reason, peer) or 0, "reason": reason, "name": peer["name"]}

    def _valid_laptop_ids(self, data):
        return ["self", *(peer_id(p["fingerprint"]) for p in data["peers"])]

    def _hidden_laptops(self, data):
        valid = self._valid_laptop_ids(data)
        hidden = []
        for item in (data.get("hiddenLaptops") or []):
            if item in valid and item not in hidden:
                hidden.append(item)
        return [] if len(hidden) >= len(valid) else hidden

    def _prune_hidden_laptops(self, data):
        if "hiddenLaptops" not in data:
            return
        kept = self._hidden_laptops(data)
        if kept:
            data["hiddenLaptops"] = kept
        else:
            data.pop("hiddenLaptops", None)

    def set_display(self, target=None, alias=None, mode=None, hidden=None, source_order=None):
        """Viewer-local names and sidebar preferences never enter discovery,
        pairing or the network advert."""
        with self._lock:
            data = self.state()
            if source_order is not None:
                valid = self._valid_laptop_ids(data)
                if (not isinstance(source_order, list) or len(source_order) > len(valid) + 128
                        or any(not isinstance(key, str) or (key not in valid and not re.fullmatch(
                            r"plugin:[a-zA-Z0-9_.-]{1,128}", key)) for key in source_order)
                        or len(set(source_order)) != len(source_order)):
                    raise ValueError
                data["sourceOrder"] = source_order
            elif mode is not None:
                if mode not in ("combined", "separate"):
                    raise ValueError
                data["runList"] = mode
            elif hidden is not None:
                if not isinstance(hidden, bool):
                    raise ValueError
                valid = self._valid_laptop_ids(data)
                if not isinstance(target, str) or target not in valid:
                    raise LinkError(404, "That laptop is no longer linked.")
                current = self._hidden_laptops(data)
                if hidden:
                    if target not in current:
                        if len(current) + 1 >= len(valid):
                            raise LinkError(409, "Keep at least one laptop in the combined list.")
                        current.append(target)
                else:
                    current = [item for item in current if item != target]
                if current:
                    data["hiddenLaptops"] = current
                else:
                    data.pop("hiddenLaptops", None)
            else:
                if not isinstance(alias, str) or len(alias.strip()) > NAME_LIMIT:
                    raise LinkError(400, "Use up to %d characters." % NAME_LIMIT)
                rows = {"self": (data, self.self_name())}
                rows.update({peer_id(p["fingerprint"]): (p, p["name"]) for p in data["peers"]})
                if not isinstance(target, str) or target not in rows:
                    raise LinkError(404, "That laptop is no longer linked.")
                row, original = rows[target]
                name = " ".join(alias.split())
                if name and any(name.casefold() in (other.casefold(), item.get("alias", "").casefold())
                                for key, (item, other) in rows.items() if key != target):
                    raise LinkError(409, "Another laptop already uses that name.")
                if name and name != original:
                    row["alias"] = name
                else:
                    row.pop("alias", None)
            self._save(data)

    def rename(self, my_name=None, peer_name=None, fingerprint=None):
        with self._lock:
            data = self.state()
            if my_name is not None:
                data["selfName"] = clean_name(my_name)
            peer = next((peer for peer in data["peers"] if fingerprint in (None, peer["fingerprint"])), None)
            if peer_name is not None and peer:
                wanted = clean_name(peer_name)
                if wanted.lower() in {name.lower() for name in self._taken_names(data, peer["fingerprint"])}:
                    raise LinkError(409, "Another laptop is already called %s." % wanted)
                peer["name"] = wanted
            self._save(data)
        self.restart_advert()

    # ---------- listener and Bonjour ----------

    def sync(self):
        """Start or stop the listener and Bonjour advert to match `enabled`."""
        with self._lock:
            want = self.enabled()
            if want and self.server is None:
                try:
                    self.identity()
                    self.server = _LinkServer(("0.0.0.0", self.link_port), self)
                except FileNotFoundError:
                    self.error = "cannot link computers without openssl. Install it and try again."
                    return
                except (OSError, subprocess.SubprocessError) as exc:
                    self.error = "could not listen on port %d: %s" % (self.link_port, getattr(exc, "strerror", None) or exc)
                    self.server = None
                    return
                self.error = None
                self.link_port = self.server.server_address[1]
                threading.Thread(target=self.server.serve_forever, daemon=True).start()
                self.restart_advert()
            elif not want and self.server is not None:
                server, self.server = self.server, None
                server.shutdown()
                server.server_close()
                self._stop_advert()

    def controls_allowed(self):
        """Whether chats on linked laptops may control the runs they opened here."""
        return self.state().get("linkedControl") is not False

    def set_controls_allowed(self, allowed):
        self._update(linkedControl=bool(allowed))

    def set_enabled(self, enabled):
        self._update(enabled=bool(enabled))
        self.sync()
        if not enabled:
            for found in list(self._live):
                self.set_live(found, online=False)
            self._hang_up()

    def admit(self, fingerprint, upstream):
        """Let a linked laptop's tunnel open, unless its link ended meanwhile.
        `upstream` is what `_hang_up` closes to end the tunnel."""
        with self._lock:
            if not self.peer(fingerprint) or self.turned_off():
                return False
            self._tunnels.setdefault(fingerprint, set()).add(upstream)
            return True

    def tunnel_peer(self, address):
        """Identify the linked caller by the admitted socket, never an HTTP header."""
        with self._lock:
            for fingerprint, sockets in self._tunnels.items():
                for upstream in sockets:
                    try:
                        if upstream.getsockname() == address:
                            return self.peer(fingerprint)
                    except OSError:
                        continue
        return None

    def release(self, fingerprint, upstream):
        with self._lock:
            self._tunnels.get(fingerprint, set()).discard(upstream)

    def _hang_up(self, fingerprint=None):
        """End the tunnels open to and from a laptop, or every laptop."""
        with self._lock:
            ended = [set(tunnels.pop(found)) for tunnels in (self._tunnels, self._outgoing)
                     for found in list(tunnels) if fingerprint in (None, found)]
        for sock in set().union(*ended):
            try:
                # Not SSLSocket's own, which drops the TLS state a reader is still using.
                socket.socket.shutdown(sock, socket.SHUT_RDWR)
            except OSError:
                pass

    def restart_advert(self):
        self._stop_advert()
        if self.server is None or not self.dns_sd:
            return
        self.clear_orphan_adverts()
        if shutil.which(self.dns_sd):
            command = [self.dns_sd, "-R", self.self_name(), SERVICE, "local"]
        elif self.dns_sd == "dns-sd" and shutil.which("avahi-publish-service"):
            command = ["avahi-publish-service", "--no-fail", "--", self.self_name(), SERVICE]
        else:
            self.error = ("Other computers can't find this one by themselves. Link it by its address, "
                          "or install Avahi's tools here.")
            return
        try:
            self._advert = subprocess.Popen(
                [*command, str(self.link_port), "fp=%s" % peer_id(self.own_fingerprint()), "v=1"],
                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        except OSError:
            self._advert = None

    def _stop_advert(self):
        advert, self._advert = self._advert, None
        if advert is None:
            return
        advert.terminate()
        try:
            advert.wait(timeout=2)
        except subprocess.TimeoutExpired:
            advert.kill()
            advert.wait()

    def clear_orphan_adverts(self):
        """Stop adverts that earlier runs of this Orc left behind. Once per process."""
        if self._swept:
            return 0
        self._swept = True
        try:
            fp = peer_id(self.own_fingerprint())
        except (OSError, LinkError, subprocess.SubprocessError, ValueError):
            return 0
        killed = 0
        for pid in orphan_adverts(self.processes(), self.link_port, fp):
            try:
                os.kill(pid, signal.SIGTERM)
                killed += 1
            except OSError:
                pass
        return killed

    def close(self):
        """Stop the listener and the advert; the server calls this on exit."""
        with self._lock:
            server, self.server = self.server, None
            if server is not None:
                server.shutdown()
                server.server_close()
            self._stop_advert()

    def discover(self, seconds=2.0):
        if not self.dns_sd:
            return []
        if shutil.which(self.dns_sd):
            command, parse = [self.dns_sd, "-Z", SERVICE, "local"], parse_browse
        elif self.dns_sd == "dns-sd" and shutil.which("avahi-browse"):
            command, parse = ["avahi-browse", "--parsable", "--resolve", "--terminate", SERVICE], parse_avahi
        else:
            return []
        with subprocess.Popen(command, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                              text=True, errors="replace") as browse:
            try:
                output = browse.communicate(timeout=seconds)[0]
            except subprocess.TimeoutExpired:
                browse.terminate()
                output = browse.communicate()[0]
        own = peer_id(self.own_fingerprint())
        return [entry for entry in parse(output) if entry["fp"] != own]

    def public_peer(self, peer):
        hello = self.hello_of(peer["fingerprint"]) or {}
        return {"id": peer_id(peer["fingerprint"]), "name": peer["name"],
                **({"splitRuns": True} if hello.get("splitRuns") is True else {}),
                **({"alias": peer["alias"]} if peer.get("alias") else {}),
                **({"appearance": peer["appearance"]} if peer.get("appearance") else {}),
                **({"headless": True} if peer.get("headless") else {}),
                "online": self.is_online(peer["fingerprint"]), "host": peer.get("host"),
                "lastSeen": peer.get("lastSeen"), "pairedAt": peer.get("pairedAt"),
                "via": peer.get("via") or VIA_CODE}

    def status(self):
        state = self.state()
        peers = [self.public_peer(peer) for peer in state["peers"]]
        return {
            "enabled": self.enabled(), "running": self.server is not None, "error": self.error,
            "selfName": self.self_name(), "selfId": self.existing_peer_id(), "linkPort": self.link_port,
            "selfHeadless": self.headless(), "linkedControl": self.controls_allowed(),
            "selfAlias": state.get("alias"), "runList": state.get("runList", "combined"),
            "hiddenLaptops": self._hidden_laptops(state), "sourceOrder": state.get("sourceOrder", []),
            "peers": peers, "peer": peers[0] if peers else None,
            "incoming": self.incoming(),
        }


class _LinkServer(ThreadingHTTPServer):
    daemon_threads = True

    def __init__(self, address, link):
        self.link = link
        super().__init__(address, _LinkHandler)

    def handle_error(self, request, client_address):
        pass


class _LinkHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server_version = "OrcLink/1"

    def setup(self):
        self.request.settimeout(10)
        _set_nodelay(self.request)
        self.request = self.server.link._server_context().wrap_socket(self.request, server_side=True)
        super().setup()

    def finish(self):
        # socketserver closes the raw socket it accepted, which the TLS
        # wrapper already took over, so the wrapper has to close itself.
        try:
            super().finish()
        finally:
            self.request.close()

    def log_message(self, *args):
        pass

    def _caller_fp(self):
        der = self.connection.getpeercert(binary_form=True)
        return hashlib.sha256(der).hexdigest() if der else None

    def _is_peer(self):
        caller = self._caller_fp()
        return bool(caller and self.server.link.peer(caller))

    def _reply(self, status, data):
        body = json.dumps(data).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _body(self):
        try:
            length = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            length = -1
        if not 0 <= length <= MAX_BODY:
            raise LinkError(413, "Request too large.")
        try:
            data = json.loads(self.rfile.read(length) or b"{}")
        except ValueError:
            raise LinkError(400, "Send JSON.")
        if not isinstance(data, dict):
            raise LinkError(400, "Send a JSON object.")
        return data

    def do_GET(self):
        if self.path == "/hello":
            caller = self._caller_fp()
            self.server.link.remember_peer_address(caller, self.client_address[0])
            return self._reply(200, self.server.link.hello(caller))
        if self.path == "/data-key":
            caller = self._caller_fp()
            if not caller or not self.server.link.peer(caller):
                return self._reply(403, {"error": "Not linked."})
            try:
                return self._reply(200, self.server.link.data_key_payload(caller))
            except LinkError as exc:
                return self._reply(exc.status, {"error": str(exc)})
            except Exception:
                return self._reply(503, {"error": "Could not read the encryption key on this computer."})
        standing = re.fullmatch(r"/standing/([0-9a-f]{64})", self.path)
        if standing:
            return self._reply(200, self.server.link.standing(standing[1]))
        self._reply(404, {"error": "Not found."})

    def do_POST(self):
        link = self.server.link
        try:
            if self.path == "/pair/request":
                return self._reply(200, link.start_pairing(self._body().get("name"), self.client_address[0]))
            if self.path == "/pair/confirm":
                return self._reply(200, link.accept_pairing(self._body(), self.client_address[0]))
            if self.path == "/pair/account":
                return self._reply(200, link.accept_account(self._body(), self._caller_fp(), self.client_address[0]))
            if self.path == "/account/nudge":
                self._body()
                link.on_nudge()
                return self._reply(200, {"ok": True})
            if self.path == "/unlink":
                peer = link.peer(self._caller_fp() or "")
                if not peer:
                    raise LinkError(403, "Not linked.")
                self._body()
                link.forget("the other laptop unlinked", peer["fingerprint"], decline=True)
                return self._reply(200, {"ok": True})
            raise LinkError(404, "Not found.")
        except LinkError as exc:
            self._reply(exc.status, {"error": str(exc),
                                     **({"declined": True} if exc.data.get("declined") else {})})

    def do_CONNECT(self):
        link = self.server.link
        if not self._is_peer():
            return self._reply(403, {"error": "Not linked."})
        match = re.fullmatch(r"127\.0\.0\.1:(\d{1,5})", self.path)
        port = int(match[1]) if match else None
        if port is None or port not in {link.orc_port, *link.tunnel_ports()}:
            return self._reply(403, {"error": "That port isn't shared over the link."})
        try:
            upstream = socket.create_connection(("127.0.0.1", port), timeout=5)
        except OSError:
            return self._reply(502, {"error": "Nothing is listening on port %d." % port})
        _set_nodelay(upstream)
        caller = self._caller_fp()
        if not link.admit(caller, upstream):
            upstream.close()
            return self._reply(403, {"error": "Not linked."})
        self.wfile.write(b"HTTP/1.1 200 Connection established\r\n\r\n")
        self.wfile.flush()
        # open_tunnel waits for this 200 before it sends a byte, so rfile
        # holds nothing buffered that the pipe would miss.
        self.close_connection = True
        upstream.settimeout(None)
        self.connection.settimeout(None)
        try:
            pipe(self.connection, upstream)
        finally:
            link.release(caller, upstream)
