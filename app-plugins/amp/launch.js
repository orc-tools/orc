import { pluginThreads } from '/js/plugin-threads.js';

const uncertain = "Amp didn't confirm the send. Check your threads in Amp before sending again.";

async function post(path, data, signal) {
  const response = await fetch('/api/amp-launch' + path, {
    method: 'POST', signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  }).catch(() => null);
  const result = await response?.json().catch(() => null);
  if (!response?.ok || !result) {
    const error = new Error(result?.error || (path ? 'Could not check Amp. Choose Amp again.' : uncertain));
    throw Object.assign(error, { signedOut: result?.code === 'signed-out' });
  }
  return result;
}

export function ampDestination(signal) {
  return {
    hint: 'Amp uses its own copy. Unpushed changes stay here.',
    async check(data) {
      const { scope } = await post('/check', data, signal);
      if (!scope) throw new Error('Choose Amp again to check your project.');
      return scope;
    },
    async send(data) {
      const { id, url } = await post('', data, signal);
      if (!/^T-[\da-z-]{8,64}$/i.test(id) || url !== 'https://ampcode.com/threads/' + id) throw new Error(uncertain);
      if (!signal.aborted) document.dispatchEvent(new CustomEvent('orc:amp-thread-started', { detail: id }));
      return { id, url };
    },
    confirmation({ id, url }, lifetime) {
      const link = document.createElement('a');
      link.className = 'nc-run-link';
      link.textContent = 'Open in Amp';
      link.href = url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      const view = document.createElement('a');
      view.className = 'nc-run-link';
      view.textContent = 'Open thread';
      const sync = () => {
        const row = pluginThreads().find(item => item.id === id && item.thread.url === url);
        const href = row?.thread.href;
        view.hidden = !href || !href.startsWith('#');
        if (!view.hidden) view.href = href;
      };
      document.addEventListener('orc:plugin-threads', sync, { signal: lifetime });
      sync();
      return ['Sent to Amp ', view, ' ', link];
    },
  };
}
