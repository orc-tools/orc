"""The Linear workspace that ticket links open in.

The review and the ticket badges live in Orc (ui/linear_review.py and
ui/run_pull_request.py) and only check whether this plugin is on. This route
keeps the one setting, in config.json's linearConflictChecks.workspace; the
older prManager.linearWorkspace is still read and moves here on the first save.
"""
import json

from run_pull_request import LINEAR_WORKSPACE_RE, configured_linear_workspace, save_linear_workspace as save

ROUTE = '/api/linear-conflict-checks/settings'


class Service:
    def __init__(self, context):
        self.context = context

    def deactivate(self):
        """Nothing runs in the background, so switching off stops at once."""
        return True

    def handle(self, handler, method, path):
        if path != ROUTE or method not in ('GET', 'POST'):
            return False
        if not self.context['is_enabled']():
            handler.json_error(404, 'Linear conflict checks is off.', False)
            return True
        if method == 'POST':
            if not handler._secret_entry_local():
                handler.json_error(403, 'Change Linear settings in Orc on this computer.', False)
                return True
            data = handler.read_json_object(4 * 1024)
            workspace = data.get('workspace') if isinstance(data, dict) else None
            workspace = workspace.strip() if isinstance(workspace, str) else None
            if workspace is None or (workspace and not LINEAR_WORKSPACE_RE.fullmatch(workspace)):
                handler.json_error(400, 'Use the workspace name from your Linear links, such as acme '
                                        'in linear.app/acme.', False)
                return True
            self.context['update_config'](lambda config: save(config, workspace))
        config = self.context['read_config']()[0]
        body = {'workspace': configured_linear_workspace(config) or ''}
        handler.send_body(json.dumps(body).encode(), 'application/json')
        return True


def activate(context):
    return Service(context)
