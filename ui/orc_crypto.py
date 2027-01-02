"""Authenticated client-side encryption (AES-256-GCM) for Orc personal data.

Uses Python's already-loaded OpenSSL libcrypto via ctypes (no third-party
packages, no subprocess per operation) and keeps the 256-bit master key only
in the local OS credential store (macOS Keychain, Windows DPAPI, or private
Linux file). Cloudflare never sees the key.

stdlib-only, like the rest of ui/.
"""
from __future__ import annotations

import base64
import contextlib
import ctypes
import ctypes.util
import hashlib
import hmac
import io
import json
import os
import re
import secrets
import ssl
import struct
import sys
import tempfile
import threading
import zlib
from collections.abc import Callable
from pathlib import Path

import keychain_secrets

KEY_SECRET = "orc.data.key"
ENVELOPE_VERSION = 1
ENVELOPE_ALG = "aes-256-gcm"
FILE_MAGIC = b"ORCE\x01"
DEFAULT_CHUNK = 256 * 1024
MAX_CHUNK = 4 * 1024 * 1024
TAG_LEN = 16
IV_LEN = 12
SALT_LEN = 16
KID_BYTES = 8
KEY_LEN = 32
_CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"
_CROCKFORD_MAP = {ch: i for i, ch in enumerate(_CROCKFORD)}
_CROCKFORD_MAP.update({"I": 1, "L": 1, "O": 0})
_HEX_RE = re.compile(r"^[0-9a-f]{64}$")
_KID_RE = re.compile(r"^[0-9a-f]{16}$")

# OpenSSL EVP_CTRL_GCM_* constants (stable across OpenSSL 1.1 / 3.x / 4.x)
_EVP_CTRL_GCM_SET_IVLEN = 0x9
_EVP_CTRL_GCM_GET_TAG = 0x10
_EVP_CTRL_GCM_SET_TAG = 0x11


class CryptoError(ValueError):
    """Encryption, decryption, key validation, or integrity check failed."""


class KeyMissingError(CryptoError):
    """Encrypted data cannot be read because no encryption key is present."""

    def __init__(self, expected_kid: str | None = None):
        self.expected_kid = expected_kid
        super().__init__(
            "This data is encrypted. Enter your recovery key or copy it from a linked computer in Settings → Account & devices."
        )


class KeyMismatchError(CryptoError):
    """Encrypted data was sealed with a different key than the one stored here."""

    def __init__(self, expected_kid: str, actual_kid: str):
        self.expected_kid = expected_kid
        self.actual_kid = actual_kid
        super().__init__(
            "This data was encrypted with a different key. Import the matching recovery key or copy it from a linked computer in Settings → Account & devices."
        )


def _load_libcrypto():
    """Return a ctypes handle with OpenSSL EVP AES-256-GCM configured."""
    # Always load OpenSSL's libcrypto explicitly first: on macOS, CDLL(None)
    # resolves symbols into Apple's private libboringssl.dylib whose EVP struct
    # layout differs from OpenSSL.
    candidates = []
    if sys.platform == "darwin":
        candidates.extend([
            "/opt/homebrew/opt/openssl@3/lib/libcrypto.dylib",
            "/opt/homebrew/lib/libcrypto.dylib",
            "/usr/local/opt/openssl@3/lib/libcrypto.dylib",
            "/usr/local/lib/libcrypto.dylib",
        ])
    else:
        candidates.extend(["libcrypto.so.3", "libcrypto.so.1.1", "libcrypto.so"])
    found = ctypes.util.find_library("crypto")
    if found and found not in candidates:
        candidates.append(found)
    ssl_file = getattr(getattr(ssl, "_ssl", None), "__file__", None)
    if ssl_file and ssl_file not in candidates:
        candidates.append(ssl_file)
    if sys.platform != "darwin":
        candidates.append(None)

    required = (
        "EVP_aes_256_gcm",
        "EVP_CIPHER_CTX_new",
        "EVP_CIPHER_CTX_free",
        "EVP_EncryptInit_ex",
        "EVP_EncryptUpdate",
        "EVP_EncryptFinal_ex",
        "EVP_DecryptInit_ex",
        "EVP_DecryptUpdate",
        "EVP_DecryptFinal_ex",
        "EVP_CIPHER_CTX_ctrl",
    )
    for name in candidates:
        try:
            lib = ctypes.CDLL(name)
        except OSError:
            continue
        if all(hasattr(lib, sym) for sym in required):
            lib.EVP_aes_256_gcm.restype = ctypes.c_void_p
            lib.EVP_aes_256_gcm.argtypes = []
            lib.EVP_CIPHER_CTX_new.restype = ctypes.c_void_p
            lib.EVP_CIPHER_CTX_new.argtypes = []
            lib.EVP_CIPHER_CTX_free.restype = None
            lib.EVP_CIPHER_CTX_free.argtypes = [ctypes.c_void_p]
            for fn in (lib.EVP_EncryptInit_ex, lib.EVP_DecryptInit_ex):
                fn.restype = ctypes.c_int
                fn.argtypes = [
                    ctypes.c_void_p,
                    ctypes.c_void_p,
                    ctypes.c_void_p,
                    ctypes.c_char_p,
                    ctypes.c_char_p,
                ]
            for fn in (lib.EVP_EncryptUpdate, lib.EVP_DecryptUpdate):
                fn.restype = ctypes.c_int
                fn.argtypes = [
                    ctypes.c_void_p,
                    ctypes.c_char_p,
                    ctypes.POINTER(ctypes.c_int),
                    ctypes.c_char_p,
                    ctypes.c_int,
                ]
            for fn in (lib.EVP_EncryptFinal_ex, lib.EVP_DecryptFinal_ex):
                fn.restype = ctypes.c_int
                fn.argtypes = [
                    ctypes.c_void_p,
                    ctypes.c_char_p,
                    ctypes.POINTER(ctypes.c_int),
                ]
            lib.EVP_CIPHER_CTX_ctrl.restype = ctypes.c_int
            lib.EVP_CIPHER_CTX_ctrl.argtypes = [
                ctypes.c_void_p,
                ctypes.c_int,
                ctypes.c_int,
                ctypes.c_void_p,
            ]
            return lib
    raise CryptoError("OpenSSL libcrypto AES-256-GCM is unavailable on this machine.")


_LIBCRYPTO = None


def _lib():
    global _LIBCRYPTO
    if _LIBCRYPTO is None:
        _LIBCRYPTO = _load_libcrypto()
    return _LIBCRYPTO


def hkdf_sha256(ikm: bytes, info: bytes, salt: bytes = b"", length: int = 32) -> bytes:
    """RFC 5869 HKDF-SHA256 key derivation."""
    if not isinstance(ikm, (bytes, bytearray)) or not ikm:
        raise CryptoError("Invalid key material.")
    if not 1 <= length <= 255 * 32:
        raise CryptoError("Invalid derived key length.")
    prk = hmac.digest(salt or (b"\x00" * 32), bytes(ikm), "sha256")
    out = bytearray()
    block = b""
    counter = 1
    while len(out) < length:
        block = hmac.digest(prk, block + info + bytes([counter]), "sha256")
        out.extend(block)
        counter += 1
    return bytes(out[:length])


def aes_gcm_encrypt(key: bytes, iv: bytes, plaintext: bytes, aad: bytes = b"") -> bytes:
    """Encrypt with AES-256-GCM and return ciphertext || 16-byte tag."""
    if len(key) != KEY_LEN or len(iv) != IV_LEN:
        raise CryptoError("Invalid AES-256-GCM key or nonce length.")
    lib = _lib()
    ctx = lib.EVP_CIPHER_CTX_new()
    if not ctx:
        raise CryptoError("Could not allocate cipher context.")
    try:
        cipher = lib.EVP_aes_256_gcm()
        if lib.EVP_EncryptInit_ex(ctx, cipher, None, None, None) != 1:
            raise CryptoError("Could not initialize AES-256-GCM.")
        if lib.EVP_CIPHER_CTX_ctrl(ctx, _EVP_CTRL_GCM_SET_IVLEN, len(iv), None) != 1:
            raise CryptoError("Could not set GCM nonce length.")
        if lib.EVP_EncryptInit_ex(ctx, None, None, key, iv) != 1:
            raise CryptoError("Could not set AES-256-GCM key.")
        out_len = ctypes.c_int(0)
        if aad:
            if lib.EVP_EncryptUpdate(ctx, None, ctypes.byref(out_len), aad, len(aad)) != 1:
                raise CryptoError("Could not authenticate AAD.")
        buf = ctypes.create_string_buffer(len(plaintext) + 16)
        written = 0
        if plaintext:
            if lib.EVP_EncryptUpdate(ctx, buf, ctypes.byref(out_len), plaintext, len(plaintext)) != 1:
                raise CryptoError("Encryption failed.")
            written = out_len.value
        fin = ctypes.create_string_buffer(16)
        fin_len = ctypes.c_int(0)
        if lib.EVP_EncryptFinal_ex(ctx, fin, ctypes.byref(fin_len)) != 1:
            raise CryptoError("Encryption finalization failed.")
        tag = ctypes.create_string_buffer(TAG_LEN)
        if lib.EVP_CIPHER_CTX_ctrl(ctx, _EVP_CTRL_GCM_GET_TAG, TAG_LEN, tag) != 1:
            raise CryptoError("Could not read GCM tag.")
        return buf.raw[:written] + fin.raw[: fin_len.value] + tag.raw[:TAG_LEN]
    finally:
        lib.EVP_CIPHER_CTX_free(ctx)


def aes_gcm_decrypt(key: bytes, iv: bytes, ciphertext_and_tag: bytes, aad: bytes = b"") -> bytes:
    """Decrypt AES-256-GCM ciphertext || 16-byte tag and verify authentication."""
    if len(key) != KEY_LEN or len(iv) != IV_LEN:
        raise CryptoError("Invalid AES-256-GCM key or nonce length.")
    if len(ciphertext_and_tag) < TAG_LEN:
        raise CryptoError("Encrypted data is truncated.")
    ciphertext = ciphertext_and_tag[:-TAG_LEN]
    tag = ciphertext_and_tag[-TAG_LEN:]
    lib = _lib()
    ctx = lib.EVP_CIPHER_CTX_new()
    if not ctx:
        raise CryptoError("Could not allocate cipher context.")
    try:
        cipher = lib.EVP_aes_256_gcm()
        if lib.EVP_DecryptInit_ex(ctx, cipher, None, None, None) != 1:
            raise CryptoError("Could not initialize AES-256-GCM.")
        if lib.EVP_CIPHER_CTX_ctrl(ctx, _EVP_CTRL_GCM_SET_IVLEN, len(iv), None) != 1:
            raise CryptoError("Could not set GCM nonce length.")
        if lib.EVP_DecryptInit_ex(ctx, None, None, key, iv) != 1:
            raise CryptoError("Could not set AES-256-GCM key.")
        out_len = ctypes.c_int(0)
        if aad:
            if lib.EVP_DecryptUpdate(ctx, None, ctypes.byref(out_len), aad, len(aad)) != 1:
                raise CryptoError("Could not authenticate AAD.")
        buf = ctypes.create_string_buffer(len(ciphertext) + 16)
        written = 0
        if ciphertext:
            if lib.EVP_DecryptUpdate(ctx, buf, ctypes.byref(out_len), ciphertext, len(ciphertext)) != 1:
                raise CryptoError("Decryption failed.")
            written = out_len.value
        tag_buf = ctypes.create_string_buffer(tag, TAG_LEN)
        if lib.EVP_CIPHER_CTX_ctrl(ctx, _EVP_CTRL_GCM_SET_TAG, TAG_LEN, tag_buf) != 1:
            raise CryptoError("Could not set GCM tag.")
        fin = ctypes.create_string_buffer(16)
        fin_len = ctypes.c_int(0)
        if lib.EVP_DecryptFinal_ex(ctx, fin, ctypes.byref(fin_len)) != 1:
            raise CryptoError("Encrypted data failed authentication. Check your encryption key.")
        return buf.raw[:written] + fin.raw[: fin_len.value]
    finally:
        lib.EVP_CIPHER_CTX_free(ctx)


# ---------- Master key management ----------


def validate_key(key: bytes) -> bytes:
    if not isinstance(key, (bytes, bytearray)) or len(key) != KEY_LEN:
        raise CryptoError("Encryption key must be 32 bytes.")
    return bytes(key)


def generate_key() -> bytes:
    return secrets.token_bytes(KEY_LEN)


def key_id(key: bytes) -> str:
    """16-hex non-secret identifier for matching keys across computers."""
    key = validate_key(key)
    return hashlib.sha256(b"orc-data-key-id:v1:" + key).hexdigest()[:16]


def format_recovery_key(key: bytes) -> str:
    """Human-friendly Crockford Base32 recovery key with 3-byte SHA-256 checksum.
    32-byte key + 3-byte checksum = 35 bytes = 280 bits = 56 Base32 chars (14x4).
    """
    key = validate_key(key)
    check = hashlib.sha256(b"orc-recovery-v1:" + key).digest()[:3]
    raw = key + check
    bits = int.from_bytes(raw, "big")
    chars = []
    for shift in range(275, -1, -5):
        chars.append(_CROCKFORD[(bits >> shift) & 0x1F])
    text = "".join(chars)
    return "-".join(text[i : i + 4] for i in range(0, len(text), 4))


def parse_recovery_key(text: str) -> bytes:
    """Parse a formatted recovery key or raw 64-char hex key."""
    if not isinstance(text, str):
        raise CryptoError("Enter a valid recovery key.")
    cleaned = re.sub(r"[\s-]+", "", text.strip())
    if _HEX_RE.fullmatch(cleaned.lower()):
        return bytes.fromhex(cleaned.lower())
    upper = cleaned.upper()
    if len(upper) != 56:
        raise CryptoError("Check the recovery key. It should have 56 characters (14 groups of 4).")
    bits = 0
    for ch in upper:
        val = _CROCKFORD_MAP.get(ch)
        if val is None:
            raise CryptoError("Check the recovery key for an invalid character.")
        bits = (bits << 5) | val
    raw = bits.to_bytes(35, "big")
    key, check = raw[:32], raw[32:]
    expected = hashlib.sha256(b"orc-recovery-v1:" + key).digest()[:3]
    if not hmac.compare_digest(check, expected):
        raise CryptoError("Check the recovery key. Its checksum did not match.")
    return key


def read_key(*, keychain=keychain_secrets) -> bytes | None:
    """Read the master key from the local OS credential store, or None if absent."""
    raw = keychain.read(KEY_SECRET)
    if not raw:
        return None
    raw = raw.strip().lower()
    if not _HEX_RE.fullmatch(raw):
        raise CryptoError("The stored encryption key is damaged. Re-import your recovery key in Settings.")
    return bytes.fromhex(raw)


def save_key(key: bytes, *, keychain=keychain_secrets) -> bytes:
    key = validate_key(key)
    keychain.save(KEY_SECRET, key.hex())
    return key


def ensure_key(*, keychain=keychain_secrets) -> tuple[bytes, bool]:
    """Return (master_key, created), generating one in the OS credential store if absent."""
    existing = read_key(keychain=keychain)
    if existing is not None:
        return existing, False
    key = generate_key()
    save_key(key, keychain=keychain)
    return key, True


def import_key(text: str, *, keychain=keychain_secrets) -> bytes:
    key = parse_recovery_key(text)
    save_key(key, keychain=keychain)
    return key


def delete_key(*, keychain=keychain_secrets) -> None:
    keychain.delete(KEY_SECRET)


# ---------- Opaque identifiers for Cloudflare D1 ----------


def opaque_namespace(name: str, key: bytes) -> str:
    """Opaque 32-hex namespace ID so Cloudflare never sees private plugin names."""
    key = validate_key(key)
    return hmac.digest(key, b"orc-ns:v1:" + name.encode("utf-8"), "sha256").hex()[:32]


def opaque_path(namespace_name: str, rel_path: str, key: bytes) -> str:
    """Opaque 32-hex path ID so Cloudflare never sees filenames or vault/project titles."""
    key = validate_key(key)
    return hmac.digest(
        key,
        b"orc-path:v1:" + namespace_name.encode("utf-8") + b"\x00" + rel_path.encode("utf-8"),
        "sha256",
    ).hex()[:32]


# ---------- JSON & small-file envelopes ----------


def is_envelope(value) -> bool:
    return (
        isinstance(value, dict)
        and set(value.keys()) == {"orcEnc", "alg", "kid", "iv", "ct"}
        and value.get("orcEnc") == ENVELOPE_VERSION
        and value.get("alg") == ENVELOPE_ALG
        and isinstance(value.get("kid"), str)
        and bool(_KID_RE.fullmatch(value["kid"]))
        and isinstance(value.get("iv"), str)
        and isinstance(value.get("ct"), str)
    )


def _frame_payload(raw: bytes) -> bytes:
    if len(raw) > 1024:
        compressed = zlib.compress(raw, 6)
        if len(compressed) < len(raw):
            return b"\x01" + compressed
    return b"\x00" + raw


def _unframe_payload(framed: bytes) -> bytes:
    if not framed:
        raise CryptoError("Encrypted payload is empty.")
    mode, body = framed[0], framed[1:]
    if mode == 0:
        return body
    if mode == 1:
        try:
            return zlib.decompress(body)
        except zlib.error as exc:
            raise CryptoError("Could not decompress encrypted payload.") from exc
    raise CryptoError("Unsupported encrypted payload encoding.")


def encrypt_bytes_envelope(data: bytes, key: bytes, domain: str) -> dict:
    key = validate_key(key)
    kid = key_id(key)
    subkey = hkdf_sha256(key, info=b"orc-enc-v1:env:" + domain.encode("utf-8"))
    iv = secrets.token_bytes(IV_LEN)
    aad = f"orc-enc:v1:{domain}:{kid}".encode("utf-8")
    ct = aes_gcm_encrypt(subkey, iv, _frame_payload(data), aad)
    return {
        "orcEnc": ENVELOPE_VERSION,
        "alg": ENVELOPE_ALG,
        "kid": kid,
        "iv": base64.b64encode(iv).decode("ascii"),
        "ct": base64.b64encode(ct).decode("ascii"),
    }


def decrypt_bytes_envelope(envelope: dict, key: bytes | None, domain: str) -> bytes:
    if not is_envelope(envelope):
        raise CryptoError("Not a valid Orc encrypted envelope.")
    expected_kid = envelope["kid"]
    if key is None:
        raise KeyMissingError(expected_kid)
    key = validate_key(key)
    actual_kid = key_id(key)
    if actual_kid != expected_kid:
        raise KeyMismatchError(expected_kid, actual_kid)
    try:
        iv = base64.b64decode(envelope["iv"], validate=True)
        ct = base64.b64decode(envelope["ct"], validate=True)
    except ValueError as exc:
        raise CryptoError("Malformed encrypted envelope.") from exc
    subkey = hkdf_sha256(key, info=b"orc-enc-v1:env:" + domain.encode("utf-8"))
    aad = f"orc-enc:v1:{domain}:{expected_kid}".encode("utf-8")
    framed = aes_gcm_decrypt(subkey, iv, ct, aad)
    return _unframe_payload(framed)


def encrypt_json(value, key: bytes, domain: str) -> dict:
    raw = json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(",", ":")).encode("utf-8")
    return encrypt_bytes_envelope(raw, key, domain)


def decrypt_json(envelope: dict, key: bytes | None, domain: str):
    raw = decrypt_bytes_envelope(envelope, key, domain)
    try:
        return json.loads(raw.decode("utf-8"))
    except (UnicodeDecodeError, ValueError) as exc:
        raise CryptoError("Decrypted JSON is malformed.") from exc


# ---------- Streaming binary file format (ORCE\x01) ----------


def is_encrypted_bytes(head: bytes) -> bool:
    return isinstance(head, (bytes, bytearray)) and bytes(head[: len(FILE_MAGIC)]) == FILE_MAGIC


def is_encrypted_file(path: Path | str) -> bool:
    try:
        with open(path, "rb") as handle:
            return is_encrypted_bytes(handle.read(len(FILE_MAGIC)))
    except OSError:
        return False


def _file_keys(key: bytes, salt: bytes, domain: str) -> tuple[bytes, bytes]:
    km = hkdf_sha256(key, salt=salt, info=b"orc-enc-v1:file:" + domain.encode("utf-8"), length=40)
    return km[:32], km[32:40]


def encrypt_stream(
    src,
    dst,
    key: bytes,
    domain: str,
    *,
    chunk_size: int = DEFAULT_CHUNK,
) -> dict:
    """Stream-encrypt src into dst in ORCE v1 format.
    Returns {plainSha, plainSize, cipherSha, cipherSize}.
    """
    key = validate_key(key)
    if not 1024 <= chunk_size <= MAX_CHUNK:
        raise CryptoError("Invalid chunk size.")
    kid_hex = key_id(key)
    kid_raw = bytes.fromhex(kid_hex)
    salt = secrets.token_bytes(SALT_LEN)
    file_key, nonce_prefix = _file_keys(key, salt, domain)
    header = FILE_MAGIC + kid_raw + struct.pack(">I", chunk_size) + salt

    plain_hash = hashlib.sha256()
    cipher_hash = hashlib.sha256()
    plain_size = 0
    cipher_size = 0

    def emit(data: bytes):
        nonlocal cipher_size
        dst.write(data)
        cipher_hash.update(data)
        cipher_size += len(data)

    emit(header)
    # Read ahead by one chunk so we know which chunk is final (prevents truncation).
    current = src.read(chunk_size)
    index = 0
    while True:
        nxt = src.read(chunk_size) if current else b""
        is_final = not nxt
        plain_hash.update(current)
        plain_size += len(current)
        iv = nonce_prefix + struct.pack(">I", index)
        aad = FILE_MAGIC + kid_raw + salt + struct.pack(">IB", index, 1 if is_final else 0)
        ct_and_tag = aes_gcm_encrypt(file_key, iv, current, aad)
        emit(struct.pack(">I", len(current)) + ct_and_tag)
        if is_final:
            break
        current = nxt
        index += 1
    return {
        "plainSha": plain_hash.hexdigest(),
        "plainSize": plain_size,
        "cipherSha": cipher_hash.hexdigest(),
        "cipherSize": cipher_size,
    }


def _read_exact(stream, count: int) -> bytes:
    parts = []
    remaining = count
    while remaining > 0:
        chunk = stream.read(remaining)
        if not chunk:
            break
        parts.append(chunk)
        remaining -= len(chunk)
    return b"".join(parts)


def decrypt_stream(src, dst, key: bytes | None, domain: str) -> dict:
    """Stream-decrypt ORCE v1 src into dst. Returns {plainSha, plainSize}."""
    hdr_len = len(FILE_MAGIC) + KID_BYTES + 4 + SALT_LEN
    header = _read_exact(src, hdr_len)
    if len(header) != hdr_len or not header.startswith(FILE_MAGIC):
        raise CryptoError("Not a valid encrypted file.")
    kid_raw = header[len(FILE_MAGIC) : len(FILE_MAGIC) + KID_BYTES]
    expected_kid = kid_raw.hex()
    if key is None:
        raise KeyMissingError(expected_kid)
    key = validate_key(key)
    actual_kid = key_id(key)
    if actual_kid != expected_kid:
        raise KeyMismatchError(expected_kid, actual_kid)
    chunk_size = struct.unpack(">I", header[len(FILE_MAGIC) + KID_BYTES : len(FILE_MAGIC) + KID_BYTES + 4])[0]
    if not 1024 <= chunk_size <= MAX_CHUNK:
        raise CryptoError("Unsupported encrypted chunk size.")
    salt = header[-SALT_LEN:]
    file_key, nonce_prefix = _file_keys(key, salt, domain)

    plain_hash = hashlib.sha256()
    plain_size = 0
    index = 0
    next_len_bytes = _read_exact(src, 4)
    if len(next_len_bytes) != 4:
        raise CryptoError("Encrypted file has no chunks.")
    while True:
        clen = struct.unpack(">I", next_len_bytes)[0]
        if clen > chunk_size:
            raise CryptoError("Encrypted chunk exceeds declared chunk size.")
        ct_and_tag = _read_exact(src, clen + TAG_LEN)
        if len(ct_and_tag) != clen + TAG_LEN:
            raise CryptoError("Encrypted chunk is truncated.")
        peek = _read_exact(src, 4)
        is_final = len(peek) == 0
        if not is_final and len(peek) != 4:
            raise CryptoError("Encrypted file trailing bytes are corrupted.")
        iv = nonce_prefix + struct.pack(">I", index)
        aad = FILE_MAGIC + kid_raw + salt + struct.pack(">IB", index, 1 if is_final else 0)
        plain = aes_gcm_decrypt(file_key, iv, ct_and_tag, aad)
        if dst is not None and plain:
            dst.write(plain)
        plain_hash.update(plain)
        plain_size += len(plain)
        if is_final:
            break
        next_len_bytes = peek
        index += 1
    return {"plainSha": plain_hash.hexdigest(), "plainSize": plain_size}


def encrypt_bytes(data: bytes, key: bytes, domain: str) -> bytes:
    out = io.BytesIO()
    encrypt_stream(io.BytesIO(data), out, key, domain)
    return out.getvalue()


def decrypt_bytes(blob: bytes, key: bytes | None, domain: str) -> bytes:
    out = io.BytesIO()
    decrypt_stream(io.BytesIO(blob), out, key, domain)
    return out.getvalue()


def encrypt_file(src_path: Path | str, dst_path: Path | str, key: bytes, domain: str) -> dict:
    src_path, dst_path = Path(src_path), Path(dst_path)
    dst_path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=dst_path.parent, prefix="." + dst_path.name + ".", suffix=".tmp")
    try:
        os.chmod(tmp, 0o600)
        with src_path.open("rb") as src, os.fdopen(fd, "wb") as dst:
            info = encrypt_stream(src, dst, key, domain)
            dst.flush()
            os.fsync(dst.fileno())
        os.replace(tmp, dst_path)
        return info
    except BaseException:
        with contextlib.suppress(OSError):
            os.unlink(tmp)
        raise


def decrypt_file(src_path: Path | str, dst_path: Path | str, key: bytes | None, domain: str) -> dict:
    src_path, dst_path = Path(src_path), Path(dst_path)
    dst_path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=dst_path.parent, prefix="." + dst_path.name + ".", suffix=".tmp")
    try:
        os.chmod(tmp, 0o600)
        with src_path.open("rb") as src, os.fdopen(fd, "wb") as dst:
            info = decrypt_stream(src, dst, key, domain)
            dst.flush()
            os.fsync(dst.fileno())
        os.replace(tmp, dst_path)
        return info
    except BaseException:
        with contextlib.suppress(OSError):
            os.unlink(tmp)
        raise


_FILE_READS = threading.local()


@contextlib.contextmanager
def file_reads():
    """Share a credential lookup across the files read for one response.

    Only readers opt in. Writes, other threads and the next request must
    still consult the credential store, even if this read fails partway.
    """
    previous = getattr(_FILE_READS, "keys", None)
    _FILE_READS.keys = {}
    try:
        yield
    finally:
        _FILE_READS.keys = previous


def file_read_key(key):
    """Resolve a caller's key provider only after finding encrypted data."""
    if not callable(key):
        return key
    keys = getattr(_FILE_READS, "keys", None)
    if keys is None:
        return key()
    if key not in keys:
        keys[key] = key()
    return keys[key]


def read_maybe_encrypted_bytes(path: Path | str, domain: str, key: bytes | Callable[[], bytes | None] | None = None) -> tuple[bytes, bool]:
    """Read a file that may be ORCE-encrypted or legacy plaintext.
    Returns (plaintext_bytes, was_encrypted).
    """
    raw = Path(path).read_bytes()
    if is_encrypted_bytes(raw):
        return decrypt_bytes(raw, file_read_key(key), domain), True
    return raw, False


def write_maybe_encrypted_bytes(path: Path | str, data: bytes, domain: str, key: bytes | None = None) -> None:
    """Atomically write bytes, encrypted when a key is present."""
    path = Path(path)
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    payload = encrypt_bytes(data, key, domain) if key is not None else data
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix="." + path.name + ".", suffix=".tmp")
    try:
        os.chmod(tmp, 0o600)
        with os.fdopen(fd, "wb") as handle:
            handle.write(payload)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(tmp, path)
    except BaseException:
        with contextlib.suppress(OSError):
            os.unlink(tmp)
        raise


def read_maybe_encrypted_json(path: Path | str, domain: str, key: bytes | None = None) -> tuple[object, bool]:
    """Read a JSON file that may be an orcEnc envelope or legacy plaintext JSON.
    Returns (value, was_encrypted).
    """
    raw = Path(path).read_text(encoding="utf-8")
    parsed = json.loads(raw)
    if is_envelope(parsed):
        return decrypt_json(parsed, key, domain), True
    return parsed, False


def write_maybe_encrypted_json(path: Path | str, value, domain: str, key: bytes | None = None) -> None:
    """Atomically write JSON, encrypted in an orcEnc envelope when a key is present."""
    path = Path(path)
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    payload = encrypt_json(value, key, domain) if key is not None else value
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix="." + path.name + ".", suffix=".tmp")
    try:
        os.chmod(tmp, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            json.dump(payload, handle, indent=2, ensure_ascii=False)
            handle.write("\n")
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(tmp, path)
    except BaseException:
        with contextlib.suppress(OSError):
            os.unlink(tmp)
        raise
