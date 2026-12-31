// A plan stays on its owner. Only an explicit pick sends its build elsewhere.
import { EVALS_REPORT } from './evals-state.js';
import { esc } from './core.js';
import { mountComputerMenu, runOnMenuHtml } from './launch-picker.js';
import { launchLaptops, openLaptop } from './linked-runs.js';
import { postLinked } from './linked-launch.js';
import { describeShipPreview } from './ship-when-done.js';
import { planDigest } from './plan-revise.js';
import { refresh } from './panel-navigation.js';

export function planComputer(view, mountBuilds) {
  const id = view.prefix + '-computer';
  const controller = new AbortController();
  const { signal } = controller;
  const holder = document.createElement('div');
  holder.className = 'plan-computer';
  holder.innerHTML = runOnMenuHtml(id) + '<span class="plan-builds-note" role="status"></span>';
  const note = holder.lastElementChild;
  let draw;
  let eligible = false;
  let loading = false;
  let failed = '';
  let generation = 0;

  function paint() {
    const here = launchLaptops.find(item => item.current && item.thisDevice && !item.connect);
    const picked = view.destination?.computer;
    const items = launchLaptops.filter(item => !item.connect);
    if (picked && !items.some(item => item.id === picked.id)) items.push({ ...picked, href: '' });
    holder.hidden = !picked && (!eligible || !here || items.length < 2);
    if (holder.hidden || !holder.isConnected) return;
    draw ||= mountComputerMenu({ id, signal, choose });
    draw({ destination: picked || here, rows: items.map(item => ({
      item, disabled: item.asleep || !item.current && !item.href,
      note: item.current ? 'This device' : item.asleep ? 'Asleep' : !item.href ? 'Unavailable' : '',
    })) });
    note.classList.toggle('is-waiting', loading);
    note.classList.toggle('is-error', !!failed);
    note.textContent = failed || (loading ? 'Checking project and models…' : '');
    note.hidden = !note.textContent;
  }

  function update() {
    paint();
    view.buildsHost.querySelector('.plan-builds-row').hidden = loading || !!failed;
    view.repaint();
  }

  async function choose(target) {
    const computer = launchLaptops.find(item => item.id === target);
    if (!computer || view.posting !== null || view.checkingGit || view.receipt) return;
    const turn = ++generation;
    failed = '';
    view.startPick = null;
    view.failures.clear();
    view.destination = computer.current ? null : { computer };
    loading = !computer.current;
    if (!loading) {
      mountBuilds();
      update();
      return;
    }
    update();
    try {
      const options = await postLinked('plan-options', { runId: view.planId, target }, computer.name);
      if (signal.aborted || generation !== turn) return;
      if (!options.launchKey || !options.checkoutKey || !options.headlessAvailable || !Array.isArray(options.agents) || !options.agents.length) {
        throw new Error(`Check the project and connect an agent on ${computer.name}, then choose it again.`);
      }
      if (!describeShipPreview(options.shipPreview || {}).known) {
        throw new Error(`Check the Ship settings and Orc version on ${computer.name}, then choose it again.`);
      }
      view.destination.options = options;
      mountBuilds(options);
    } catch (error) {
      if (signal.aborted || generation !== turn) return;
      failed = error.message;
    }
    loading = false;
    update();
  }

  document.addEventListener('orc:launch-laptops', paint, { signal });
  return {
    holder,
    paint,
    offer(show) { eligible = show; paint(); },
    get blocked() { return loading || !!failed || !view.ship.view; },
    destroy() { controller.abort(); },
  };
}

export function linkedBuildHtml(view) {
  const { name, runId, queued } = view.receipt;
  const label = !runId ? 'Retry' : view.receipt.comparison ? 'Open comparison' : 'Open build';
  const status = runId ? (queued ? 'Queued on ' : 'Started on ') : 'Awaiting confirmation from ';
  return `<div class="plan-start-row"><span role="status">${status}${esc(name)}</span>
    <orc-button size="compact" data-linked-build${view.posting !== null ? ' disabled' : ''}>${label}</orc-button></div>
    ${view.linkError ? `<p class="plan-step-error" role="alert">${esc(view.linkError)}</p>` : ''}`;
}

export async function startLinkedPlan(view, number, shipChoice = {}) {
  const retry = !!view.receipt;
  if (view.posting !== null || view.computer.blocked && !retry) return;
  const { target, name, runId } = view.receipt || {};
  if (runId) {
    const owner = launchLaptops.find(item => item.peerId === target);
    const hash = '#' + encodeURIComponent(runId) + '/' + (view.receipt.comparison ? EVALS_REPORT : '__chat__');
    if (owner?.current) location.hash = hash;
    else await openLaptop(owner?.id || target, hash, {});
    return;
  }
  const computer = retry ? { id: target, name } : view.destination.computer;
  view.posting = number;
  view.linkError = '';
  view.failures.clear();
  view.repaint();
  try {
    const request = { target: computer.id, runId: view.planId };
    if (retry) request.retry = view.receipt.requestId;
    else {
      const source = view.source;
      const choices = view.builds.choices();
      // Keep evals inside choices so an older peer refuses an unknown launch
      // instead of silently starting a single build.
      if (shipChoice.evals) {
        const { agent, model, account, claudeAccount, permissionMode } = choices;
        request.choices = { agent, model, account, claudeAccount, permissionMode, orchestration: false, evals: shipChoice.evals };
      } else request.choices = choices;
      request.autoMerge = !shipChoice.evals && shipChoice.autoMerge === true;
      if (request.autoMerge) request.shipPreview = view.destination.options.shipPreview;
      request.launchKey = view.destination.options.launchKey;
      request.checkoutKey = view.destination.options.checkoutKey;
      request.planDigest = await planDigest(source);
      if (!view.alive || view.source !== source || !view.canStart || view.receipt) return;
    }
    const reply = await postLinked('plan-start', request, computer.name);
    if (!reply.runId || reply.target !== computer.id) throw new Error('No build confirmed. Retry to check.');
    view.receipt = reply;
  } catch (error) {
    view.linkError = error.message;
    view.failures.set(number, error.message);
  } finally {
    view.posting = null;
    if (view.alive) view.repaint();
    await refresh({ force: true });
  }
}
