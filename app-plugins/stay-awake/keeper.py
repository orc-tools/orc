"""Hold an idle-sleep assertion for the lifetime of Orc's desktop server.

The macOS child watches the server PID. Windows cannot watch a WSL PID, so
its helper waits for the server's end of a pipe to close, even on a crash.
"""

import os
import select
import subprocess
import threading

import windows_host

# The request belongs to the calling thread. Keep it on that thread until
# EOF and let Windows turn off the display as usual.
WINDOWS_REQUEST = '''
Add-Type -TypeDefinition '
using System;
using System.Runtime.InteropServices;
public static class OrcAwake {
    [DllImport("kernel32.dll")]
    static extern uint SetThreadExecutionState(uint flags);
    public static void Hold() {
        const uint ES_CONTINUOUS = 0x80000000, ES_SYSTEM_REQUIRED = 1;
        if (SetThreadExecutionState(ES_CONTINUOUS | ES_SYSTEM_REQUIRED) == 0) return;
        try {
            Console.Write("1");
            Console.Out.Flush();
            Console.OpenStandardInput().ReadByte();
        } finally {
            SetThreadExecutionState(ES_CONTINUOUS);
        }
    }
}'
[OrcAwake]::Hold()
'''


def enabled(config):
    ui = config.get("ui") if isinstance(config, dict) else None
    return isinstance(ui, dict) and ui.get("stayAwake") is True


def _stop(process):
    if process.stdin is not None:
        process.stdin.close()
    elif process.poll() is None:
        process.terminate()
    try:
        process.wait(timeout=2)
    except subprocess.TimeoutExpired:
        process.kill()
        process.wait()


class Keeper:
    def __init__(self, spawn=None, pid=None):
        self._spawn = spawn or subprocess.Popen
        self._pid = os.getpid() if pid is None else pid
        self._process = None
        self._lock = threading.Lock()
        self.error = None

    @property
    def active(self):
        return self._process is not None and self._process.poll() is None

    def _start(self):
        if not windows_host.WSL:
            return self._spawn(["caffeinate", "-i", "-w", str(self._pid)],
                               stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                               stderr=subprocess.DEVNULL, start_new_session=True)

        process = self._spawn(windows_host.powershell_command(WINDOWS_REQUEST),
                              stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                              stderr=subprocess.DEVNULL, start_new_session=True)
        # Starting PowerShell does not mean Windows accepted the request.
        with process.stdout:
            ready = select.poll()
            ready.register(process.stdout, select.POLLIN)
            if ready.poll(5000) and process.stdout.read(1) == b'1':
                return process
        _stop(process)
        raise OSError('PowerShell did not confirm the request')

    def sync(self, on):
        with self._lock:
            self.error = None
            if on and self.active:
                return
            previous, self._process = self._process, None
            if previous is not None:
                _stop(previous)
            if not on:
                return

            name = 'the Windows sleep request' if windows_host.WSL else 'caffeinate'
            try:
                self._process = self._start()
            except OSError as exc:
                self.error = "could not start %s: %s" % (name, exc)
                return
            # Keep the warning until the replacement survives one more sync.
            if previous is not None:
                self.error = "%s stopped (exit status %s) and was restarted" % (name, previous.poll())
