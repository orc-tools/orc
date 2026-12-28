import { onOrcDocument } from './orc-documents.js';
import { toast } from './toast.js';

export const isZipFile = file => /\.zip$/i.test(file?.name || '');

export function startPluginDrops() {
  if (!window.ORC_APP_PLUGINS?.canManage) return;
  onOrcDocument(doc => {
    // Windows Explorer can withhold the file name and MIME type until drop.
    // Let the usual attachment and reorder targets handle their drags first.
    doc.addEventListener('dragover', event => {
      if (!event.defaultPrevented && event.dataTransfer?.types.includes('Files')) event.preventDefault();
    });
    doc.addEventListener('drop', event => {
      if (!window.ORC_APP_PLUGINS?.canManage || event.defaultPrevented) return;
      if (doc === document && event.target.closest?.('#app-plugin-settings')) return;
      const files = Array.from(event.dataTransfer?.files || []);
      if (!files.length || !files.every(isZipFile)) return;
      // Cancel the attachment, leaving its handlers to clear the drag outline.
      event.preventDefault();
      if (files.length !== 1) return toast('Drop one zip at a time.');
      import('./plugin-zip.js').then(module => module.checkPluginZip(files[0]))
        .catch(error => toast('Could not check the zip', { tone: 'error', description: error.message }));
    }, true);
  });
}
