from dataclasses import dataclass
import io
import json
from pathlib import Path
import re


class OperationError(ValueError):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


@dataclass
class ApplicationResult:
    data: object
    status: int


class ApplicationRequest:
    def __init__(self, method, path, body=b'', headers=None):
        self.command, self.path = method, path
        self.headers = {'Content-Length': str(len(body)), 'Content-Type': 'application/json', **(headers or {})}
        self.rfile = io.BytesIO(body)
        self.result = None

    def _lan_gate(self):
        return True

    def _on_lan(self):
        return False

    def _respond(self, status, body=b'', ctype=None, extra_headers=None):
        self.result = ApplicationResult(json.loads(body) if body else None, status)

    def send_error(self, code, message=None, explain=None):
        return self.json_error(code, message or {400: 'bad request', 403: 'forbidden', 404: 'not found'}.get(code, 'request failed'), False)


def application_request(runtime, method, path, body=b'', headers=None):
    cls = type('LocalApplicationRequest', (ApplicationRequest, runtime['ApplicationHandler']), {})
    return cls(method, path, body, headers)


def runs_list(runtime):
    return runtime['runs_payload_bytes']()


def run_directory(runtime, run_id):
    if not isinstance(run_id, str) or not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_.-]{0,255}', run_id):
        raise OperationError(400, 'runId: invalid identity or path')
    path = Path(runtime['RUNS']).resolve() / run_id
    if path.is_symlink():
        raise OperationError(400, 'invalid run identity')
    if not path.is_dir():
        raise OperationError(404, 'run not found')
    return path


def runs_start(runtime, arguments, **options):
    """Start a run as the composer does. `options` go to start_run (`cwd`,
    `extra`, `meta_fields`) for callers inside the server."""
    if len(json.dumps(arguments, allow_nan=False).encode()) > 256 * 1024:
        raise OperationError(400, 'empty or oversized body')
    request = application_request(runtime, 'POST', '/api/new-conversation')
    request.start_run(arguments, **options)
    return request.result
