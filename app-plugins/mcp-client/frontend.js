// Thin boot shell for the MCP client plugin (#mcp-client). The full view and
// its /js/mcp-tab.js inspector load on demand the first time the view opens.
import { $ } from '/js/core.js';

const HASH = 'mcp-client';
const ICON_ATTRS = 'width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
const MCP_CLIENT_ICON = `<svg ${ICON_ATTRS}><path d="M9 3v4M15 3v4"/><path d="M6.5 7h11v3.5a5.5 5.5 0 0 1-11 0z"/><path d="M12 16v5"/></svg>`;

export async function setupMcp(options, base, lifetime) {
  const { setupServer } = await import('./agent-servers.js');
  return setupServer(options, base, lifetime);
}

export async function activate({ signal, base, commands, view }) {
  let mounted = null;
  let mounting = null;
  let open = false;
  let pendingHash = null;
  let pendingNewEnv = false;

  const ensureMounted = () => {
    if (mounted) return Promise.resolve(mounted);
    if (!mounting) {
      mounting = import('./client-view.js').then(mod => mod.mountMcpClientView({ signal, base })).then(handle => {
        if (signal.aborted) {
          handle.dispose();
          return null;
        }
        mounted = handle;
        return handle;
      }, err => {
        mounting = null;
        throw err;
      });
    }
    return mounting;
  };

  const show = hash => {
    open = true;
    pendingHash = hash;
    if (mounted) {
      mounted.show(hash);
      if (pendingNewEnv) {
        pendingNewEnv = false;
        mounted.openEnvironment();
      }
      return;
    }
    ensureMounted().then(handle => {
      if (!handle || !open || signal.aborted) return;
      handle.show(pendingHash);
      if (pendingNewEnv) {
        pendingNewEnv = false;
        handle.openEnvironment();
      }
    }, () => {});
  };

  const hide = () => {
    open = false;
    pendingNewEnv = false;
    mounted?.hide();
  };

  const button = document.createElement('orc-icon-button');
  button.id = 'mcp-client-btn';
  button.setAttribute('href', `#${HASH}`);
  button.setAttribute('label', 'MCP client');
  button.dataset.caption = 'MCP';
  button.setAttribute('size', 'compact');
  button.innerHTML = MCP_CLIENT_ICON;
  if ($('skills-btn')) $('skills-btn').after(button);
  else if ($('servers-btn')) $('servers-btn').after(button);
  else if ($('sidebar-more')) $('sidebar-more').before(button);
  else $('sidebar-footer')?.append(button);

  commands(() => [
    { label: 'Open MCP client', sub: 'See each project\'s MCP servers and try their tools', action: () => { location.hash = HASH; } },
    {
      label: 'New throwaway environment',
      sub: 'Try an MCP server by URL with an agent that loads only it',
      action: () => {
        pendingNewEnv = true;
        if (location.hash === `#${HASH}` || location.hash.startsWith(`#${HASH}/`)) {
          show(location.hash);
          return;
        }
        location.hash = HASH;
      },
    },
  ]);
  view({ hash: HASH, subroutes: true, show, hide });

  return () => {
    open = false;
    pendingNewEnv = false;
    mounted?.dispose();
    mounted = null;
    button.remove();
  };
}
