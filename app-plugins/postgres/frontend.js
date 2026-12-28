// Boot shell for the Postgres plugin (#postgres): a sidebar footer button and
// palette entries. The screen itself (view.js) loads the first time it opens.
import { $ } from '/js/core.js';
import { DATABASE_ICON, HASH } from './shared.js';

export async function activate({ signal, base, commands, view }) {
  let mounted = null;
  let mounting = null;
  let open = false;
  let wanted = '';

  const ensureMounted = () => {
    if (mounted) return Promise.resolve(mounted);
    if (!mounting) {
      mounting = import('./view.js').then(mod => mod.mountPostgresView({ signal, base })).then(handle => {
        if (signal.aborted) {
          handle.dispose();
          return null;
        }
        mounted = handle;
        return handle;
      }, error => {
        mounting = null;
        throw error;
      });
    }
    return mounting;
  };

  const show = hash => {
    open = true;
    wanted = hash;
    ensureMounted().then(handle => {
      if (handle && open && !signal.aborted) handle.show(wanted);
    }, () => {});
  };

  const hide = () => {
    open = false;
    mounted?.hide();
  };

  const button = document.createElement('orc-icon-button');
  button.id = 'postgres-btn';
  button.setAttribute('href', `#${HASH}`);
  button.setAttribute('label', 'Postgres');
  button.dataset.caption = 'Postgres';
  button.setAttribute('size', 'compact');
  button.innerHTML = DATABASE_ICON;
  const anchor = $('calendar-btn') || $('evals-btn') || $('stats-btn');
  if (anchor) anchor.after(button);
  else if ($('sidebar-more')) $('sidebar-more').before(button);
  else $('sidebar-footer')?.append(button);

  commands(() => [
    { label: 'Open Postgres', sub: 'Browse a database and run SQL', action: () => { location.hash = HASH; } },
    { label: 'Find Postgres databases', sub: 'Quick start: the databases Orc finds on this computer', action: () => { location.hash = `${HASH}/connections`; } },
  ]);
  view({ hash: HASH, subroutes: true, show, hide });

  return () => {
    open = false;
    mounted?.dispose();
    mounted = null;
    button.remove();
  };
}
