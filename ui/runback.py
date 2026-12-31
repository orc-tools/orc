"""What Runback (ui/js/runback.js) needs beside the sidebar's run list, which
does not index every link in a handoff."""
import json
import re

import safe_files
import stat_cache


# Send only the identity, never prompt text, link titles, queries or fragments.
# Consume other URLs whole: a target inside a redirect isn't a work link.
URL = re.compile(r"(?<![\w/])https?://[^\s<>|`]+", re.I)
WORK = re.compile(
    r"https://(?:linear\.app/[\w-]+/issue/[a-z][a-z0-9]*-\d+"
    r"|github\.com/[\w.-]+/[\w.-]+/(?:pull|issues)/\d+"
    r"|ampcode\.com/threads/T-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}"
    r"|[\w-]+\.slack\.com/archives/[a-z0-9]+/p\d+)"
    r"(?=[/?#]|$)", re.I | re.ASCII)


def prompt_links(path):
    root = path.parents[2]
    data = safe_files.read_bytes(root, path.relative_to(root), 128 * 1024)
    found = {}
    for url in URL.finditer((data or b'').decode('utf-8', 'replace')):
        match = WORK.match(url[0].rstrip('.,;:!?)\'"}]'))
        if match:
            found[match[0]] = None
            if len(found) == 64:
                break
    return list(found)


class Service:
    def __init__(self, runs_dir, listed_runs, tickets):
        self.runs_dir, self.listed_runs, self.tickets = runs_dir, listed_runs, tickets
        self.prompts = stat_cache.FileCache(prompt_links, limit=16384)

    def get(self, handler, _path):
        if not handler._signed_in_device():
            handler.json_error(403, 'Open Runback on a signed-in device.', False)
            return True
        root = self.runs_dir()
        listed = {row['id'] for row in self.listed_runs(fresh=True)}
        links = {}
        for run in listed:
            found = self.prompts.get(root / run / 'inputs/start-prompt.txt')
            if found:
                links[run] = found
        # Note identifiers can coincide with Linear keys. Keep them separate.
        notes = {}
        locked = []
        tickets, broken = self.tickets().list_tickets(locked=locked)
        for ticket in tickets:
            for run in ticket.get('runIds', []):
                if run in listed:
                    notes.setdefault(run, []).append(ticket['id'])
        body = json.dumps(dict(links=links, notes=notes, missingNotes=bool(broken or locked)))
        handler._respond(200, body.encode(), 'application/json', {'Cache-Control': 'no-store'})
        return True
