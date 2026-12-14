"""Publish an approved pull request or update its body through the GitHub CLI."""
import re
import sys

from delivery_record import DeliveryError
from pr_body_images import local_paths


def create_pr(command, repo, slug, base, branch, title, body, images):
    """Open the PR. Returns its URL and whether its body is pr-body.md whole:
    an old gh leaves the Screenshots section out."""
    args = ["gh", "pr", "create", "--repo", slug, "--base", base, "--head", branch,
            "--title", title]
    if images and "--attach" not in command(["gh", "pr", "create", "--help"], repo):
        text = re.sub(r"(?ims)^#{2,3} Screenshots[ \t]*$.*?(?=^#{1,3} |\Z)", "",
                      body.read_text(encoding="utf-8")).strip()
        if local_paths(text, body):
            raise DeliveryError("GitHub CLI 2.99 or newer is required for images outside Screenshots")
        print("Screenshots skipped (gh < 2.99).", file=sys.stderr)
        return command([*args, "--body-file", "-"], repo, stdin=text + "\n"), False
    for image in images:
        args.extend(["--attach", image])
    return command([*args, "--body-file", body], repo), True


def edit_body(command, repo, url, body, images):
    """Replace the PR's body with pr-body.md, uploading its screenshots."""
    args = ["gh", "pr", "edit", url, "--body-file", body]
    if images and "--attach" not in command(["gh", "pr", "edit", "--help"], repo):
        raise DeliveryError("GitHub CLI 2.99 or newer is required to update a PR body with screenshots")
    for image in images:
        args.extend(["--attach", image])
    command(args, repo)
