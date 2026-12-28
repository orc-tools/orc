"""Start commands on a Mac without copying the server to do it.

`subprocess` only uses posix_spawn when a call names no folder and leaves the
parent's files open to the child. Almost none of Orc's calls do, so each one
forked. A fork marks every page the server holds copy-on-write, with Python's
lock held throughout, and every page the server then touches faults once more:
tens of milliseconds of kernel time per command in a server holding 1.6 GB.
posix_spawn builds the child from nothing, whatever the parent's size.

`install()` gives this process's `subprocess.Popen` a posix_spawn start that
also takes a folder, closed files, passed files and a new session. A call it
does not cover, and a start that fails, goes the stock way: that is what raises
the exact error a caller expects. Linux needs none of this, as Python uses
vfork there.
"""
import ctypes
import inspect
import os
import signal
import subprocess
import sys

# <sys/spawn.h>
_SETSIGDEF = 0x0004
_SETSID = 0x0400
_CLOEXEC_DEFAULT = 0x4000

# What `_execute_child` has taken since Python 3.11, the oldest Orc runs on. An
# install on a Python that changed it leaves subprocess alone.
_PARAMETERS = (
    "self", "args", "executable", "preexec_fn", "close_fds", "pass_fds", "cwd", "env",
    "startupinfo", "creationflags", "shell", "p2cread", "p2cwrite", "c2pread", "c2pwrite",
    "errread", "errwrite", "restore_signals", "gid", "gids", "uid", "umask",
    "start_new_session", "process_group")
_stock_execute_child = getattr(subprocess.Popen, "_execute_child", None)


def _load_libc():
    """The C calls a start makes, or None where one of them is missing."""
    libc = ctypes.CDLL(None)
    handle, text, number = ctypes.POINTER(ctypes.c_void_p), ctypes.c_char_p, ctypes.c_int
    strings = ctypes.POINTER(text)
    try:
        for name, arguments in (
                ("posix_spawn", (ctypes.POINTER(number), text, handle, handle, strings, strings)),
                ("posix_spawnattr_init", (handle,)),
                ("posix_spawnattr_destroy", (handle,)),
                ("posix_spawnattr_setflags", (handle, ctypes.c_short)),
                ("posix_spawnattr_setsigdefault", (handle, ctypes.POINTER(ctypes.c_uint32))),
                ("posix_spawn_file_actions_init", (handle,)),
                ("posix_spawn_file_actions_destroy", (handle,)),
                ("posix_spawn_file_actions_adddup2", (handle, number, number)),
                ("posix_spawn_file_actions_addinherit_np", (handle, number)),
                ("posix_spawn_file_actions_addchdir_np", (handle, text))):
            function = getattr(libc, name)
            function.argtypes, function.restype = arguments, number
    except AttributeError:
        return None
    return libc


_LIBC = _load_libc() if sys.platform == "darwin" else None


def _spawn(path, argv, environment, folder, streams, keep, restore_signals, new_session):
    """One posix_spawn. Returns the child's pid, or None when it did not start.
    ctypes lets go of Python's lock for the call, so other threads run on."""
    attributes, actions, pid = ctypes.c_void_p(), ctypes.c_void_p(), ctypes.c_int()
    if _LIBC.posix_spawnattr_init(ctypes.byref(attributes)):
        return None
    try:
        if _LIBC.posix_spawn_file_actions_init(ctypes.byref(actions)):
            return None
        try:
            # Every file is closed in the child but the ones named below.
            flags = _CLOEXEC_DEFAULT
            if restore_signals:
                # Python ignores these two; the child gets their defaults back.
                ignored = ctypes.c_uint32(1 << (signal.SIGPIPE - 1) | 1 << (signal.SIGXFSZ - 1))
                if _LIBC.posix_spawnattr_setsigdefault(ctypes.byref(attributes), ctypes.byref(ignored)):
                    return None
                flags |= _SETSIGDEF
            if new_session:
                flags |= _SETSID
            failed = _LIBC.posix_spawnattr_setflags(ctypes.byref(attributes), flags)
            for number, stream in enumerate(streams):
                failed = failed or (
                    _LIBC.posix_spawn_file_actions_addinherit_np(ctypes.byref(actions), number)
                    if stream == -1 else
                    _LIBC.posix_spawn_file_actions_adddup2(ctypes.byref(actions), stream, number))
            for number in keep:
                failed = failed or _LIBC.posix_spawn_file_actions_addinherit_np(ctypes.byref(actions), number)
            if folder is not None:
                failed = failed or _LIBC.posix_spawn_file_actions_addchdir_np(ctypes.byref(actions), folder)
            if failed or _LIBC.posix_spawn(
                    ctypes.byref(pid), path, ctypes.byref(actions), ctypes.byref(attributes),
                    (ctypes.c_char_p * (len(argv) + 1))(*argv, None),
                    (ctypes.c_char_p * (len(environment) + 1))(*environment, None)):
                return None
            return pid.value
        finally:
            _LIBC.posix_spawn_file_actions_destroy(ctypes.byref(actions))
    finally:
        _LIBC.posix_spawnattr_destroy(ctypes.byref(attributes))


def _programs(executable, env):
    """The files a child would try to run for `executable`, in its PATH order.
    None when one of them depends on the folder the child starts in."""
    if os.path.dirname(executable):
        return [executable] if os.path.isabs(executable) else None
    folders = [os.fsencode(folder) for folder in os.get_exec_path(env)]
    if not all(map(os.path.isabs, folders)):
        return None
    return [path for path in (os.path.join(folder, executable) for folder in folders)
            if os.access(path, os.X_OK)]


def _start(args, executable, pass_fds, cwd, env, shell, streams, restore_signals, new_session):
    """Start the child, or None to leave it to the stock way."""
    argv = [args] if isinstance(args, (str, bytes, os.PathLike)) else list(args)
    if shell:
        argv = [executable or "/bin/sh", "-c", *argv]
    try:
        argv = [os.fsencode(word) for word in argv]
        program = os.fsencode(executable or argv[0])
        folder = None if cwd is None else os.fsencode(cwd)
        environment = [os.fsencode(name) + b"=" + os.fsencode(value) for name, value in
                       (os.environb.copy() if env is None else env).items()]
        # A name holding "=" is the stock way's to refuse.
        plain = env is None or not any(b"=" in os.fsencode(name) for name in env)
    except (IndexError, TypeError, ValueError):
        return None
    # C would read a NUL as the end of the word.
    if not plain or any(b"\0" in word for word in (*argv, *environment, program, folder or b"")):
        return None
    programs = _programs(program, env)
    if not programs:
        return None
    sys.audit("subprocess.Popen", executable or argv[0], args, cwd, env)
    for path in programs:
        pid = _spawn(path, argv, environment, folder, streams, sorted(map(int, pass_fds)),
                     restore_signals, new_session)
        if pid is not None:
            return pid
    return None


def _execute_child(self, args, executable, preexec_fn, close_fds, pass_fds, cwd, env,
                   startupinfo, creationflags, shell,
                   p2cread, p2cwrite, c2pread, c2pwrite, errread, errwrite,
                   restore_signals, gid, gids, uid, umask, start_new_session, process_group):
    streams = (p2cread, c2pwrite, errwrite)
    if (close_fds and preexec_fn is None and gid is None and gids is None and uid is None
            and umask < 0 and process_group == -1
            # A redirect that is itself 0, 1 or 2 would need moving out of the way first.
            and all(stream == -1 or stream > 2 for stream in streams)
            and all(int(fd) > 2 for fd in pass_fds)):
        pid = _start(args, executable, pass_fds, cwd, env, shell, streams, restore_signals, start_new_session)
        if pid is not None:
            self.pid = pid
            self._child_created = True
            self._close_pipe_fds(p2cread, p2cwrite, c2pread, c2pwrite, errread, errwrite)
            return
    _stock_execute_child(
        self, args, executable, preexec_fn, close_fds, pass_fds, cwd, env,
        startupinfo, creationflags, shell,
        p2cread, p2cwrite, c2pread, c2pwrite, errread, errwrite,
        restore_signals, gid, gids, uid, umask, start_new_session, process_group)


def install():
    """Make every later start in this process a posix_spawn where it can be.
    Returns whether it did. Python's own switch for turning posix_spawn off,
    `_PYTHON_SUBPROCESS_USE_POSIX_SPAWN=0`, turns this off too."""
    if (_LIBC is None or not getattr(subprocess, "_USE_POSIX_SPAWN", False)
            or not hasattr(subprocess.Popen, "_close_pipe_fds")
            or tuple(inspect.signature(_stock_execute_child).parameters) != _PARAMETERS):
        return False
    subprocess.Popen._execute_child = _execute_child
    return True


def uninstall():
    """Go back to the stock way."""
    subprocess.Popen._execute_child = _stock_execute_child
