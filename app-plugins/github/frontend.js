import { mountAlerts } from './alerts.js';
import { githubBodyHtml } from '/js/integrations.js';
import { loadGithubCli, postGithubCliAction } from '/js/github-cli.js';

export function activate({ settings, signal }) {
  settings(card => {
    const body = document.createElement('div');
    body.className = 'integration-body';
    card.append(body);
    let timer, unmount;
    const paint = github => {
      if (!body.isConnected) return;
      unmount?.();
      body.innerHTML = githubBodyHtml(github);
      const alerts = document.createElement('div');
      alerts.className = 'integration-body';
      const activity = document.createElement('details');
      activity.innerHTML = '<summary>GitHub activity</summary><div class="integration-body"></div>';
      const rule = body.querySelector('.integration-rule');
      if (!rule) return;
      while (rule.nextSibling) activity.lastElementChild.append(rule.nextSibling);
      body.append(alerts, rule.cloneNode(), activity);
      unmount = mountAlerts(alerts, signal);
      if (github?.signingIn) timer = setTimeout(load, 3000);
    };
    const fail = error => { unmount?.(); body.textContent = error.message; };
    const load = () => loadGithubCli().then(paint, fail);
    body.addEventListener('click', event => {
      const button = event.target.closest('[data-gh-action]');
      if (!button || button.disabled) return;
      button.disabled = true;
      clearTimeout(timer);
      postGithubCliAction(button.dataset.ghAction).then(data => paint(data.github), fail);
    }, { signal });
    load();
    return () => { clearTimeout(timer); unmount?.(); body.remove(); };
  });
}
