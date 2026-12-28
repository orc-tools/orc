// Keep the panel extension's public contract, using the run tab lifecycle.
import { draftInChat } from './panel-navigation.js';
import { registerMainTab } from './plugin-main-tabs.js';

export function registerRunTab(plugin, { id, label, icon, when, mount }, signal) {
  if (typeof mount !== 'function') throw new Error('Invalid run tab');
  registerMainTab(`panel-${plugin}`, { id, label, icon, when, async mount({ run, slot, signal }) {
    if (signal.aborted) return;
    slot.classList.add('plugin-run-panel');
    const draftChat = text => !signal.aborted && draftInChat(run, text);
    const dispose = await mount({ run, slot, signal, draftChat });
    if (typeof dispose !== 'function') return;
    if (signal.aborted) dispose();
    else signal.addEventListener('abort', dispose, { once: true });
  } }, signal);
}
