"""Whether a deployed address answers, even while this machine's DNS is stale."""

from __future__ import annotations

import http.client
import ipaddress
import json
import socket
import ssl
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

DOH_ENDPOINTS = (
    "https://1.1.1.1/dns-query",
    "https://8.8.8.8/resolve",
)


def _is_ip_literal(hostname: str) -> bool:
    try:
        ipaddress.ip_address(hostname)
        return True
    except ValueError:
        return False


def _format_http_status(code: object, reason: object = None) -> str:
    text = f"HTTP {code}"
    if isinstance(reason, str):
        cleaned = reason.strip()
        if cleaned and cleaned.lower() != text.lower() and not cleaned.lower().startswith("http "):
            return f"{text} {cleaned}"
    return text


def _classify_url_error(err: BaseException) -> tuple[str, str]:
    if isinstance(err, urllib.error.HTTPError):
        return ("http", _format_http_status(err.code, err.reason))
    cause = err.reason if isinstance(err, urllib.error.URLError) else err
    if isinstance(cause, ssl.SSLError):
        detail = str(cause).strip() or cause.__class__.__name__
        return ("tls", f"TLS error: {detail}")
    if isinstance(cause, socket.gaierror):
        detail = str(cause).strip() or cause.__class__.__name__
        return ("dns", f"DNS lookup failed ({detail})")
    if isinstance(cause, (TimeoutError, socket.timeout)):
        return ("timeout", "timed out")
    detail = str(cause).strip() or cause.__class__.__name__
    return ("connection", f"connection error: {detail}")


def _resolve_upstream_dns(
    hostname: str,
    *,
    opener=None,
    timeout: float = 5.0,
) -> tuple[list[str], str | None]:
    """Resolve global A/AAAA records via IP-literal DoH, bypassing system DNS caches."""
    clean_host = hostname.strip().rstrip(".")
    if not clean_host or "." not in clean_host or _is_ip_literal(clean_host):
        return ([], None)
    fetch = opener or urllib.request.urlopen
    last_error: str | None = None
    for endpoint in DOH_ENDPOINTS:
        ips: list[str] = []
        seen: set[str] = set()
        for rtype in ("A", "AAAA"):
            query = urllib.parse.urlencode({"name": clean_host, "type": rtype})
            req = urllib.request.Request(
                f"{endpoint}?{query}",
                headers={"Accept": "application/dns-json", "User-Agent": "orc"},
            )
            try:
                with fetch(req, timeout=timeout) as resp:
                    payload = json.loads(resp.read().decode("utf-8"))
            except Exception as err:  # noqa: BLE001
                last_error = str(err).strip() or err.__class__.__name__
                continue
            if not isinstance(payload, dict) or payload.get("Status") != 0:
                continue
            answers = payload.get("Answer")
            if not isinstance(answers, list):
                continue
            for entry in answers:
                if not isinstance(entry, dict) or entry.get("type") not in (1, 28):
                    continue
                data = entry.get("data")
                if not isinstance(data, str):
                    continue
                try:
                    addr = ipaddress.ip_address(data.strip())
                except ValueError:
                    continue
                if not addr.is_global:
                    continue
                ip_str = str(addr)
                if ip_str not in seen:
                    seen.add(ip_str)
                    ips.append(ip_str)
        if ips:
            return (ips, None)
    return ([], last_error)


def _fetch_via_ip(url: str, ip: str, *, timeout: float = 10.0) -> int:
    """Request an HTTP(S) URL via a resolved IP while enforcing TLS cert and hostname checks."""
    parsed = urllib.parse.urlsplit(url)
    scheme = parsed.scheme.lower()
    hostname = parsed.hostname
    if scheme not in ("http", "https") or not hostname:
        raise ValueError(f"Unsupported URL for IP probe: {url}")
    default_port = 443 if scheme == "https" else 80
    port = parsed.port or default_port
    host_header = hostname if port == default_port else f"{hostname}:{port}"
    path = parsed.path or "/"
    if parsed.query:
        path = f"{path}?{parsed.query}"

    raw_sock = socket.create_connection((ip, port), timeout=timeout)
    if scheme == "https":
        context = ssl.create_default_context()
        try:
            sock: socket.socket = context.wrap_socket(raw_sock, server_hostname=hostname)
        except BaseException:
            raw_sock.close()
            raise
        conn: http.client.HTTPConnection = http.client.HTTPSConnection(
            hostname, port=port, timeout=timeout, context=context,
        )
    else:
        sock = raw_sock
        conn = http.client.HTTPConnection(hostname, port=port, timeout=timeout)
    conn.sock = sock
    try:
        conn.request("GET", path, headers={"Host": host_header, "User-Agent": "orc"})
        resp = conn.getresponse()
        status = resp.status
        resp.close()
        return status
    finally:
        conn.close()


def _verify_via_upstream_dns(
    url: str,
    *,
    dns_error: str,
    timeout: float,
    resolver,
    ip_fetcher,
) -> tuple[bool, str, str | None]:
    parsed = urllib.parse.urlsplit(url)
    hostname = parsed.hostname
    if (
        parsed.scheme.lower() not in ("http", "https")
        or not hostname
        or "." not in hostname.strip().rstrip(".")
        or _is_ip_literal(hostname)
    ):
        return (False, dns_error, None)
    ips, resolve_error = resolver(hostname, timeout=min(5.0, timeout))
    if not ips:
        if resolve_error:
            return (False, f"{dns_error}; upstream DNS error: {resolve_error}", None)
        return (False, f"{dns_error}; upstream DNS returned no addresses", None)
    last_reason = dns_error
    for ip in ips:
        try:
            status = ip_fetcher(url, ip, timeout=timeout)
        except (ssl.SSLError, TimeoutError, socket.timeout, OSError, http.client.HTTPException, ValueError) as err:
            kind, reason = _classify_url_error(err)
            last_reason = reason
            if kind == "tls":
                return (False, reason, None)
            continue
        if isinstance(status, int) and 200 <= status < 400:
            return (True, "", ip)
        return (False, _format_http_status(status), None)
    return (False, last_reason, None)


def _verify_live_url(
    url: str,
    *,
    opener=urllib.request.urlopen,
    sleep=time.sleep,
    clock=time.monotonic,
    timeout: float = 30.0,
    resolver=None,
    ip_fetcher=None,
) -> tuple[bool, str | None, str | None]:
    """Verify live URL returns HTTP 2xx/3xx; returns (ok, error_reason, fallback_ip)."""
    resolve = resolver or _resolve_upstream_dns
    fetch_ip = ip_fetcher or _fetch_via_ip
    deadline = clock() + timeout
    last_error = "no HTTP status"
    while True:
        remaining = deadline - clock()
        req_timeout = min(10.0, max(1.0, remaining)) if remaining > 0 else 10.0
        req = urllib.request.Request(url, headers={"User-Agent": "orc"})
        try:
            with opener(req, timeout=req_timeout) as resp:
                status = getattr(resp, "status", None)
                if status is None and hasattr(resp, "getcode"):
                    status = resp.getcode()
                if isinstance(status, int) and 200 <= status < 400:
                    return (True, None, None)
                last_error = _format_http_status(status) if isinstance(status, int) else "no HTTP status"
        except urllib.error.HTTPError as err:
            try:
                _, last_error = _classify_url_error(err)
            finally:
                err.close()
        except (urllib.error.URLError, ssl.SSLError, TimeoutError, socket.timeout, OSError) as err:
            kind, reason = _classify_url_error(err)
            if kind == "dns":
                ok, fallback_reason, fallback_ip = _verify_via_upstream_dns(
                    url,
                    dns_error=reason,
                    timeout=req_timeout,
                    resolver=resolve,
                    ip_fetcher=fetch_ip,
                )
                if ok:
                    return (True, None, fallback_ip)
                last_error = fallback_reason
            else:
                last_error = reason
        if clock() >= deadline:
            return (False, last_error, None)
        sleep(3)


def check_live_url(
    label: str,
    live_url: str,
    *,
    opener=urllib.request.urlopen,
    sleep=time.sleep,
    clock=time.monotonic,
    stream=None,
) -> bool:
    out_stream = stream or sys.stdout
    ok, reason, fallback_ip = _verify_live_url(live_url, opener=opener, sleep=sleep, clock=clock)
    if ok:
        if fallback_ip:
            print(
                f"Verified {live_url} via upstream DNS ({fallback_ip}) after local DNS lookup failed.",
                file=out_stream,
                flush=True,
            )
        return True
    print(f"{label}, but {live_url} check failed: {reason}.", file=out_stream, flush=True)
    return False
