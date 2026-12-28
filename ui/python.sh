# Finds the Python that runs Orc. install.sh and bin/orc-ui source it, so it
# keeps to bash 3.2, which is what macOS has.
#
# Orc needs 3.11 (tomllib). A new Mac has only Apple's 3.9, and an app started
# from Finder has nothing newer on PATH. The first of these that is new enough
# runs Orc: ORC_PYTHON; the copy install.sh downloads when a computer has none;
# python3 on PATH, then a versioned python3.1x; and the same search on the PATH
# an interactive login shell sets, where pyenv, mise and asdf add themselves.
ORC_OWN_PYTHON="$HOME/.orc/python/bin/python3"

# Apple's own python3 is never run: it is 3.9 at best, and without the Command
# Line Tools it opens an install prompt.
python_ok() {
  [ "$1" != /usr/bin/python3 ] || [ "$(uname -s)" != Darwin ] || return 1
  "$1" -c 'import sys; sys.exit(sys.version_info < (3, 11))' >/dev/null 2>&1
}

# The first new enough Python in the folders of $1, a PATH.
python_in() {
  local IFS=: dir candidate
  for dir in $1; do
    candidate="$dir/python3"
    [ -n "$dir" ] && [ -x "$candidate" ] || continue
    python_ok "$candidate" && { printf '%s\n' "$candidate"; return 0; }
  done
  for dir in $1; do
    for candidate in "$dir"/python3.[1-9][0-9]; do
      [ -n "$dir" ] && [ -x "$candidate" ] || continue
      python_ok "$candidate" && { printf '%s\n' "$candidate"; return 0; }
    done
  done
  return 1
}

# PATH as an interactive login shell sets it, or nothing after 5 seconds.
login_shell_path() {
  local out pid
  out="$(mktemp "${TMPDIR:-/tmp}/orc-ui-login-path.XXXXXX")" || return 0
  "${SHELL:-/bin/zsh}" -lic 'printf "\n__ORC_LOGIN_PATH__=%s\n" "$PATH"' </dev/null >"$out" 2>/dev/null &
  pid=$!
  for _ in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20 \
           21 22 23 24 25 26 27 28 29 30 31 32 33 34 35 36 37 38 39 40 \
           41 42 43 44 45 46 47 48 49 50; do
    kill -0 "$pid" 2>/dev/null || break
    sleep 0.1
  done
  # An interactive shell ignores a plain kill.
  kill -KILL "$pid" 2>/dev/null || true
  wait "$pid" 2>/dev/null || true
  # Profiles can print their own lines, so only the marked one counts.
  sed -n 's/^__ORC_LOGIN_PATH__=//p' "$out" | tail -n 1
  command rm -f "$out"
}
LOGIN_SHELL_PATH=""
LOGIN_SHELL_PATH_READ=0
ensure_login_shell_path() {
  if [ "$LOGIN_SHELL_PATH_READ" = 0 ]; then
    LOGIN_SHELL_PATH="$(login_shell_path)"
    LOGIN_SHELL_PATH_READ=1
  fi
}

# Sets ORC_PYTHON to that Python's path. Returns 1 when there is none.
find_python() {
  if [ -n "${ORC_PYTHON:-}" ]; then
    ORC_PYTHON="$(command -v "$ORC_PYTHON")"
    return
  fi
  if python_ok "$ORC_OWN_PYTHON"; then
    ORC_PYTHON="$ORC_OWN_PYTHON"
    return 0
  fi
  ORC_PYTHON="$(python_in "$PATH")" && return 0
  ensure_login_shell_path
  ORC_PYTHON="$(python_in "$LOGIN_SHELL_PATH")"
}

# Whether `#!/usr/bin/env python3` finds a new enough Python in the shell an
# agent's commands run in. A Mac's login shell puts /usr/bin ahead of the
# folders it inherited, so what python3 is on this script's PATH proves nothing.
login_shell_python_ok() {
  local IFS=: dir
  ensure_login_shell_path
  for dir in ${LOGIN_SHELL_PATH:-$PATH}; do
    [ -n "$dir" ] && [ -x "$dir/python3" ] || continue
    python_ok "$dir/python3"
    return
  done
  return 1
}

# An install computes about forty of these, all on small files, so what is
# measured here is interpreter startup, not hashing: 0.29s through openssl,
# 0.56s through shasum, 1.20s through python3. openssl prints
# "SHA256(path)= <hex>", so the digest is the last field. Every branch emits the
# same lowercase hex, so digests recorded by an earlier install stay valid.
file_sha256() {
  if command -v openssl >/dev/null 2>&1; then
    openssl dgst -sha256 "$1" | awk '{print $NF}'
  elif command -v shasum >/dev/null 2>&1; then
    shasum -a 256 "$1" | awk '{print $1}'
  elif command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$1" | awk '{print $1}'
  elif [ -n "${ORC_PYTHON:-}" ]; then
    "$ORC_PYTHON" - "$1" <<'PY'
import hashlib, sys
with open(sys.argv[1], "rb") as handle:
    print(hashlib.file_digest(handle, "sha256").hexdigest())
PY
  else
    # Unknown can never match a recorded SHA-256, so uninstall preserves the
    # file when no hashing tool is available.
    echo unavailable
  fi
}

# The python-build-standalone build for this computer, the kind uv installs:
# its SHA-256, then its address. To move to a newer one, take all four digests
# from that release's SHA256SUMS.
python_build() {
  local release=20261215 version=3.13.18 digest triple
  case "$(uname -s)-$(uname -m)" in
    Darwin-arm64)
      triple=aarch64-apple-darwin
      digest=d48c41b0e03bb060c3a87e18b00e4b1947671fb0286fa6c9066e1637f40c82c8 ;;
    Darwin-x86_64)
      triple=x86_64-apple-darwin
      digest=f42a1c210e73a27dcbecb5bafc0ef6733b5d9f2606c73fc714ecef3e3428cfc0 ;;
    Linux-aarch64 | Linux-arm64)
      triple=aarch64-unknown-linux-gnu
      digest=6ba18019c976442543df14609e3c8d32943a85dff417900cea3fc9290a61748d ;;
    Linux-x86_64)
      triple=x86_64-unknown-linux-gnu
      digest=ff74eb4cbfedf13968cb04545b4626bbcd1c05bf976f7dbaa625cb5143ef44b7 ;;
    *) return 1 ;;
  esac
  printf '%s %s\n' "$digest" \
    "https://github.com/astral-sh/python-build-standalone/releases/download/$release/cpython-$version%2B$release-$triple-install_only_stripped.tar.gz"
}

# Downloads that build into $1/python and sets ORC_PYTHON to it, or sets
# PYTHON_PROBLEM to what went wrong and returns 1.
fetch_python() {
  local folder="$1" build
  build="$(python_build)" || {
    PYTHON_PROBLEM="Install one, then try again."
    return 1
  }
  # The speed limit ends a download that has stalled.
  curl -fsSL --retry 2 --connect-timeout 20 --speed-limit 1000 --speed-time 60 \
    -o "$folder/python.tar.gz" "${build#* }" 2>"$folder/curl.log" || {
    PYTHON_PROBLEM="Downloading it failed: check the internet connection, then try again. $(tail -n 1 "$folder/curl.log")"
    return 1
  }
  if [ "$(file_sha256 "$folder/python.tar.gz")" != "${build%% *}" ]; then
    PYTHON_PROBLEM="The download arrived damaged. Try again."
    return 1
  fi
  if ! tar -xzf "$folder/python.tar.gz" -C "$folder" || ! python_ok "$folder/python/bin/python3"; then
    PYTHON_PROBLEM="The one Orc downloads does not run here. Install one, then try again."
    return 1
  fi
  ORC_PYTHON="$folder/python/bin/python3"
}
