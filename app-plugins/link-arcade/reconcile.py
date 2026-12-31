"""Three-way merge of validated snapshots. None means explicitly deleted."""
from copy import deepcopy

from . import media
from .library import ArcadeError

# What a look at the original page filled in. Every computer can do that alone.
LOOKED_UP = ('title', 'post', 'excerpt', *media.PICTURES)


def empty():
    return {'items': {}, 'boards': {}}


def describe(row):
    if not row:
        return 'Deleted'
    if 'frames' in row:
        return row['name'] + ' · ' + ' / '.join(f['caption'] or f['id'][:6] for f in row['frames'])[:500]
    return ' · '.join(filter(None, (row['title'], row.get('url'), row['note'],
                                    row.get('files', {}).get('cover', {}).get('sha', '')[:8])))[:1200]


def _merge_history(old_h, here_h, there_h):
    old_h = old_h or []
    here_h = here_h or []
    there_h = there_h or []
    if here_h == there_h:
        return deepcopy(here_h)
    if here_h == old_h:
        return deepcopy(there_h)
    if there_h == old_h:
        return deepcopy(here_h)
    # Combine appended turns from both computers without duplicating shared prefix.
    merged = list(deepcopy(there_h))
    seen = {(t.get('asked'), t.get('reply')) for t in merged}
    for turn in here_h:
        sig = (turn.get('asked'), turn.get('reply'))
        if sig not in seen:
            merged.append(deepcopy(turn))
            seen.add(sig)
    return merged[-40:]


def _board_core(row):
    if not row:
        return row
    return {k: row[k] for k in ('id', 'name', 'frames')}


def _merge_board_extras(old_b, here_b, there_b, chosen):
    if not chosen:
        return chosen
    merged = deepcopy(chosen)
    history = _merge_history(
        (old_b or {}).get('history'),
        (here_b or {}).get('history'),
        (there_b or {}).get('history'),
    )
    if history:
        merged['history'] = history
    else:
        merged.pop('history', None)
    for extra in ('proposal', 'undo'):
        old_v = (old_b or {}).get(extra)
        here_v = (here_b or {}).get(extra)
        there_v = (there_b or {}).get(extra)
        if here_v == there_v:
            val = here_v
        elif here_v == old_v:
            val = there_v
        elif there_v == old_v:
            val = here_v
        else:
            val = chosen.get(extra)
        if val is not None:
            merged[extra] = deepcopy(val)
        else:
            merged.pop(extra, None)
    return merged


def _merge_chat(old_c, here_c, there_c, live_items):
    old_c = old_c or {'history': []}
    here_c = here_c or {'history': []}
    there_c = there_c or {'history': []}
    out = {'history': _merge_history(old_c.get('history'), here_c.get('history'), there_c.get('history'))}
    old_p, here_p, there_p = old_c.get('proposal'), here_c.get('proposal'), there_c.get('proposal')
    if here_p == there_p:
        prop = here_p
    elif here_p == old_p:
        prop = there_p
    elif there_p == old_p:
        prop = here_p
    else:
        prop = here_p or there_p
    if isinstance(prop, dict) and all(live_items.get(f['id']) for f in prop.get('frames', [])):
        out['proposal'] = deepcopy(prop)
    return out


def _share_lookups(old, here, there):
    """Two computers can look up the same post. That is never a question for the owner."""
    if not here or not there or here['kind'] != 'link':
        return old, here, there
    old, here, there = deepcopy(old), deepcopy(here), deepcopy(there)

    def read(row, field):
        return (row or {}).get(field), (row or {}).get('files', {}).get(field)

    def put(row, field, value):
        for target, found in ((row, value[0]), (row.setdefault('files', {}), value[1])):
            if found is None:
                target.pop(field, None)
            else:
                target[field] = deepcopy(found)
        if not row['files']:
            del row['files']

    own_covers = False
    named = [row for row in (here, there) if row.get('renamed')]
    for field in LOOKED_UP:
        if field == 'title' and named:
            if len(named) == 1:  # A name someone chose beats one that was looked up.
                for row in filter(None, (old, here, there)):
                    row['title'] = named[0]['title']
            continue
        before, mine, theirs = (read(row, field) for row in (old, here, there))
        if field == 'cover' and mine != theirs and before not in (mine, theirs):
            own_covers = True  # Both can be deliberate, so the owner chooses.
            continue
        if field == 'second' and own_covers:
            continue  # It belongs beside its own cover.
        value = mine if theirs == before else theirs
        # Settle it on the old row too, which leaves only real edits to compare.
        for row in filter(None, (old, here, there)):
            put(row, field, value)
    return old, here, there


def merge(base, local, remote, choices=None):
    """Never compare clocks or treat an absent ID as a removal."""
    result, conflicts = empty(), {}

    def choose(section, key, here, there):
        name = section + '/' + key
        conflicts[name] = {'section': section, 'id': key, 'local': describe(here), 'remote': describe(there)}
        if choices is not None:
            if choices.get(name) not in ('local', 'remote'):
                raise ArcadeError(409, 'Choose a version for each change, then try again.')
            return here if choices[name] == 'local' else there
        return here

    for section, rows in result.items():
        old, here, there = (snapshot[section] for snapshot in (base, local, remote))
        if old.keys() - here.keys() or old.keys() - there.keys():
            raise ArcadeError(409, 'A library record disappeared without a deletion. Check the library before syncing.')
        for key in dict.fromkeys([*here, *there]):
            if section == 'boards':
                old_v = old.get(key)
                here_v = here.get(key)
                there_v = there.get(key)
                if key not in here or (key in old and _board_core(here_v) == _board_core(old_v)):
                    chosen = there_v
                elif key not in there or _board_core(here_v) == _board_core(there_v) or (key in old and _board_core(there_v) == _board_core(old_v)):
                    chosen = here_v
                else:
                    chosen = choose(section, key, here_v, there_v)
                value = _merge_board_extras(old_v, here_v, there_v, chosen)
            else:
                was, mine, theirs = old.get(key), here.get(key), there.get(key)
                if key in here and key in there and mine != was and theirs != was:
                    was, mine, theirs = _share_lookups(was, mine, theirs)
                if key not in here or (key in old and mine == was):
                    value = theirs
                elif key not in there or mine == theirs or (key in old and theirs == was):
                    value = mine
                else:
                    value = choose(section, key, mine, theirs)
            rows[key] = deepcopy(value)

    # Review dependencies of both alternatives up front. Selecting a different
    # board at confirmation must never introduce another, unseen question.
    for key, board in result['boards'].items():
        variants = (local['boards'][key], remote['boards'][key]) if 'boards/' + key in conflicts else (board,)
        for variant in variants:
            for frame in variant['frames'] if variant else ():
                item = frame['id']
                if result['items'][item] is None and 'items/' + item not in conflicts:
                    result['items'][item] = choose('items', item, local['items'][item], remote['items'][item])

    # Keeping an edited save also keeps its captions. Reinsert the chosen
    # side's frames where automatic deletion pruning was the only change.
    for key, board in result['boards'].items():
        if not board:
            continue
        frames = board['frames']
        if 'boards/' + key not in conflicts:
            present = {frame['id'] for frame in frames}
            for source in (local, remote):
                original = source['boards'].get(key)
                if not original:
                    continue
                for n, frame in enumerate(original['frames']):
                    item = frame['id']
                    if (item not in present and 'items/' + item in conflicts and result['items'][item]
                            and source['items'].get(item) and (not local['items'].get(item) or not remote['items'].get(item))):
                        frames.insert(n, deepcopy(frame))
                        present.add(item)
        board['frames'] = [f for f in frames if result['items'][f['id']]]
        if board.get('proposal') and not all(result['items'].get(f['id']) for f in board['proposal']['frames']):
            board.pop('proposal', None)
        if board.get('undo') and not all(result['items'].get(f['id']) for f in board['undo']):
            board.pop('undo', None)

    result['chat'] = _merge_chat(base.get('chat'), local.get('chat'), remote.get('chat'), result['items'])
    return result, list(conflicts.values())
