"""Edit a named Codex table with TOML Kit, verify the whole file with tomllib."""
import math
import tomllib

import bundled_python


def same(left, right):
    """TOML distinguishes true, 1 and 1.0; unchanged NaNs are still NaNs."""
    if type(left) is not type(right):
        return False
    if isinstance(left, dict):
        return left.keys() == right.keys() and all(same(left[k], right[k]) for k in left)
    if isinstance(left, list):
        return len(left) == len(right) and all(same(a, b) for a, b in zip(left, right))
    return left == right or (isinstance(left, float) and math.isnan(left) and math.isnan(right))


def _take_tail(table, tk):
    """TOML Kit attaches comments introducing the next table to the last
    subtable of this one. Set them aside across an insertion or deletion."""
    while isinstance(table, (tk.items.Table, tk.items.AoT)):
        if isinstance(table, tk.items.AoT):
            table = table[-1]
            continue
        body = table.value.body
        if body and isinstance(body[-1][1], (tk.items.Table, tk.items.AoT)):
            table = body[-1][1]
            continue
        start = len(body)
        while start and body[start - 1][0] is None:
            start -= 1
        tail = body[start:]
        del body[start:]
        return tail
    return []


def _remove(table, name, tk):
    if isinstance(table, tk.items.Table):
        # Deletion leaves a null slot at each occurrence, including dotted keys.
        body = table.value.body
        tails = [(i, _take_tail(value, tk)) for i, (key, value) in enumerate(body) if key == name]
        del table[name]
        for index, tail in tails:
            if tail:
                comments = ''.join(item.as_string() for _, item in tail).lstrip('\r\n')
                body[index] = (None, tk.ws(comments))
    else:
        del table[name]


def _update(table, entry, tk):
    before = table.unwrap()
    if isinstance(table, tk.container.OutOfOrderTableProxy) and before.keys() != entry.keys():
        # A split table can lose the next section's comments if a fragment
        # disappears. Only change its shape for plain dotted assignments.
        for part in table._tables:
            nested = any(isinstance(v, (tk.items.Table, tk.items.AoT)) for _, v in part.value.body)
            if nested or not part.is_super_table():
                raise ValueError('ambiguous split table')
    tail = _take_tail(table, tk)
    for key in before.keys() - entry.keys():
        _remove(table, key, tk)
    for key, value in entry.items():
        if same(before.get(key), value):
            continue
        if isinstance(value, dict) and isinstance(before.get(key), dict):
            _update(table[key], value, tk)
        elif isinstance(value, dict) and (not isinstance(table, tk.items.Table) or table.is_super_table()):
            # A new [header] inside a dotted key would capture its siblings.
            inline = tk.inline_table()
            inline.update(value)
            table[key] = inline
        else:
            table[key] = value
    if tail:
        table.value.body.extend(tail)


def render(text, expected, section, name, *, rename=None):
    """Return only a lossless, independently validated edit, otherwise None."""
    tk = bundled_python.load('tomlkit')
    try:
        doc = tk.parse(text)
        if doc.as_string() != text:
            return None
        entry = expected[section].get(name)
        append = ''
        if rename is not None:
            # No public rename API. Change only the spelling of the parsed key
            # in each fragment, retaining its position, dots and separators.
            for key, group in doc.body:
                if key == section:
                    for field, item in group.value.body:
                        if field == name:
                            raw = field.as_string()
                            field._original = raw.replace(raw.strip(), tk.key(rename).as_string())
                            if isinstance(item, tk.items.Table):
                                item.invalidate_display_name()
        elif entry is None:
            for key, group in doc.body:
                if key == section and name in group:
                    _remove(group, name, tk)
        elif section in doc and name in doc[section]:
            _update(doc[section][name], entry, tk)
        elif (section not in doc or isinstance(doc[section], tk.container.OutOfOrderTableProxy)
              or any(k == section and k.is_dotted() for k, _ in doc.body)):
            # A [header] between dotted assignments would change their scope.
            if text and not text.endswith(('\n\n', '\r\n\r\n')):
                append = '\n' if text.endswith('\n') else '\n\n'
            append += tk.dumps({section: {name: entry}})
        else:
            group = doc[section]
            tail = _take_tail(group, tk)
            group[name] = entry
            if tail:
                group[name].value.body.extend(tail)
        candidate = doc.as_string() + append
        if '\r\n' in text and '\n' not in text.replace('\r\n', ''):
            candidate = candidate.replace('\r\n', '\n').replace('\n', '\r\n')
        actual = tomllib.loads(candidate)
        # Removing the last implicit subtable also removes its implicit parent.
        if not expected[section]:
            actual.setdefault(section, {})
        if same(actual, expected):
            return candidate
    except (tk.exceptions.TOMLKitError, ValueError, TypeError, LookupError, RecursionError, OverflowError):
        pass
    return None
