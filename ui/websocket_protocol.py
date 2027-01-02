"""WebSocket messages over Orc's existing socket and HTTP server transports."""

import threading

from bundled_python import load

# Callers import this module only when opening a WebSocket.
wsproto = load("wsproto")
connection = load("wsproto.connection")
events = load("wsproto.events")
frames = load("wsproto.frame_protocol")
utilities = load("wsproto.utilities")
h11 = load("h11")
Opcode = frames.Opcode
ConnectionState = connection.ConnectionState


def accept_key(key):
    return utilities.generate_accept_token(key.encode()).decode()


class Rejected(ConnectionError):
    def __init__(self, status):
        super().__init__(f"WebSocket upgrade refused (HTTP {status})")
        self.status = status


class _MessageLimit(load("wsproto.extensions").Extension):
    """Local frame hook, never negotiated. Reject a declared length before
    reading the body, counting wire bytes even across split UTF-8 characters."""

    def __init__(self, limit):
        self.limit = limit
        self.used = 0

    def enabled(self):
        return True

    def offer(self):
        return False

    def frame_inbound_header(self, proto, opcode, rsv, payload_length):
        # wsproto can revisit a header while waiting for the masking key.
        self.control = opcode.iscontrol()
        self.total = self.used + payload_length
        if not self.control and self.total > self.limit:
            return frames.CloseReason.MESSAGE_TOO_BIG
        return frames.RsvBits(False, False, False)

    def frame_inbound_complete(self, proto, fin):
        if not self.control:
            self.used = 0 if fin else self.total


class Protocol:
    """One reader, concurrent writers. Never wait for input under the write lock."""

    def __init__(self, read, write, *, server=False, limit=None):
        self.read = read
        self.write = write
        # Serialize whole writes, but let the reader drain the other direction
        # while a send is blocked. Only state transitions need both locks.
        self.lock = threading.RLock()
        self._state = threading.Lock()
        self.connection = connection.Connection(connection.SERVER if server else connection.CLIENT,
                                                [_MessageLimit(limit)] if limit else [])
        self.partial = bytearray()
        self.close_reply = None

    def upgrade(self, target, *, host="localhost", headers=(), protocol=None, lines=None, line_size=65536):
        """Run the client handshake. Keep the first frames if they arrived
        with the response; only HTTP bytes go to the handshake parser."""
        handshake = wsproto.WSConnection(connection.CLIENT)
        request = events.Request(host=host, target=target, extra_headers=list(headers),
                                 subprotocols=[protocol] if protocol else [])
        try:
            self.write(handshake.send(request))
            data = bytearray()
            start = count = 0
            while True:
                chunk = self.read(4096)
                if not chunk:
                    raise ConnectionError("WebSocket closed during upgrade")
                data.extend(chunk)
                if lines is None and len(data) > line_size:
                    raise ConnectionError("Oversized WebSocket upgrade")
                while (end := data.find(b"\r\n", start)) > start:
                    count += 1
                    if end - start > line_size or (lines is not None and count > lines):
                        raise ConnectionError("Oversized WebSocket upgrade")
                    start = end + 2
                if end == start:
                    break
                if len(data) - start > line_size + 1:
                    raise ConnectionError("Oversized WebSocket upgrade")
            handshake.receive_data(bytes(data[:start + 2]))
            event = next(handshake.events(), None)
        except (utilities.ProtocolError, h11.ProtocolError, UnicodeError):
            # A malformed request header could contain a bearer token.
            raise ConnectionError("Invalid WebSocket upgrade") from None
        if isinstance(event, events.RejectConnection):
            raise Rejected(event.status_code)
        if not isinstance(event, events.AcceptConnection) or event.subprotocol != protocol:
            raise ConnectionError("WebSocket upgrade was not accepted")
        self.connection.receive_data(data[start + 2:])

    def send(self, data):
        self._send(events.TextMessage(data=data) if isinstance(data, str) else events.BytesMessage(data=data))

    def _send(self, event):
        with self.lock:
            with self._state:
                if self.close_reply or self.connection.state != ConnectionState.OPEN:
                    raise ConnectionError("WebSocket closed")
                frame = self.connection.send(event)
            self.write(frame)

    def close(self, code=1000):
        with self.lock:
            with self._state:
                if self.connection.state not in (ConnectionState.OPEN, ConnectionState.REMOTE_CLOSING):
                    return
                frame = self.connection.send(self.close_reply or events.CloseConnection(code=code))
            try:
                self.write(frame)
            except OSError:
                pass

    def poll(self):
        """One buffered event, or None when more input is needed. The relay
        counts control frames and unfinished messages as activity."""
        with self._state:
            if self.close_reply or self.connection.state != ConnectionState.OPEN:
                raise EOFError("WebSocket closed")
            event = next(self.connection.events(), None)
            if event is None:
                return None
            if isinstance(event, events.CloseConnection):
                self.close_reply = event.response()
                return Opcode.CLOSE, event.code
        if isinstance(event, events.Ping):
            self._send(event.response())
            return Opcode.PING, event.payload
        if isinstance(event, events.Pong):
            return Opcode.PONG, event.payload
        text = isinstance(event, events.TextMessage)
        self.partial.extend(event.data.encode() if text else event.data)
        if not event.frame_finished:
            return None
        if not event.message_finished:
            return Opcode.CONTINUATION, b""
        data, self.partial = bytes(self.partial), bytearray()
        return (Opcode.TEXT if text else Opcode.BINARY), data

    def read_more(self):
        data = self.read(65536)
        if not data:
            raise EOFError("WebSocket disconnected")
        with self._state:
            self.connection.receive_data(data)

    def recv(self):
        while True:
            message = self.poll()
            if message is None:
                self.read_more()
            elif message[0] in (Opcode.TEXT, Opcode.BINARY, Opcode.CLOSE):
                return message
