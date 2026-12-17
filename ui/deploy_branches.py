"""Branch filters shared by deploy providers, the merge queue and build watches."""

from fnmatch import fnmatchcase


def normalize_rules(rules):
    """Keep only complete rules. Dropping just a bad exclusion could admit a branch."""
    if not isinstance(rules, list):
        return []
    result = []
    for rule in rules:
        if not isinstance(rule, dict):
            continue
        include, exclude = rule.get("include"), rule.get("exclude")
        if not isinstance(include, list) or not include or not isinstance(exclude, list):
            continue
        if all(isinstance(p, str) and p.strip() for p in (*include, *exclude)):
            result.append({"include": [p.strip() for p in include], "exclude": [p.strip() for p in exclude]})
    return result


def matches(rules, branch):
    """Each trigger admits its own branches independently of other triggers."""
    return bool(branch) and any(
        any(fnmatchcase(branch, pattern) for pattern in rule["include"])
        and not any(fnmatchcase(branch, pattern) for pattern in rule["exclude"])
        for rule in rules
    )
