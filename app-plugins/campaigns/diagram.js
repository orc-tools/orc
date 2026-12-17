import { esc } from '/js/core.js';

let libraryPromise = null;
let renderSeq = 0;
let renderQueue = Promise.resolve();
const darkPreference = matchMedia('(prefers-color-scheme: dark)');

function activeMode() {
  return document.documentElement.dataset.theme || (darkPreference.matches ? 'dark' : 'light');
}

async function loadMermaid() {
  libraryPromise ||= import('/vendor/orc-mermaid.min.js')
    .then(mod => mod.default)
    .catch(err => {
      libraryPromise = null;
      throw err;
    });
  return libraryPromise;
}

export function renderMermaidInto(container, source, { onFallback } = {}) {
  if (!container) return;
  const text = String(source || '').trim();
  const mode = activeMode();
  if (container.dataset.renderedSource === text && container.dataset.renderedMode === mode && container.querySelector('svg')) {
    return;
  }
  container.dataset.renderedSource = text;
  container.dataset.renderedMode = mode;

  if (!text) {
    container.innerHTML = '<p class="cmp-empty-note">No Mermaid diagram yet.</p>';
    return;
  }

  renderQueue = renderQueue.then(async () => {
    if (!container.isConnected) return;
    if (container.dataset.renderedSource !== text || container.dataset.renderedMode !== mode) return;
    const staging = document.createElement('div');
    staging.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none;inset:0 auto auto 0;';
    document.body.append(staging);
    try {
      const renderer = await loadMermaid();
      renderer.initialize({
        startOnLoad: false,
        securityLevel: 'strict',
        suppressErrorRendering: true,
        theme: mode === 'dark' ? 'dark' : 'default',
        fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, sans-serif',
        htmlLabels: false,
        flowchart: {
          htmlLabels: false,
          wrappingWidth: 260,
          curve: 'basis',
        },
        secure: [
          'secure', 'securityLevel', 'startOnLoad', 'suppressErrorRendering',
          'maxTextSize', 'maxEdges', 'htmlLabels', 'flowchart',
          'themeCSS', 'themeVariables', 'fontFamily',
        ],
      });
      const id = `orc-cmp-mermaid-${++renderSeq}`;
      const { svg } = await renderer.render(id, text, staging);
      if (!container.isConnected) return;
      if (container.dataset.renderedSource !== text) return;
      container.innerHTML = svg;
      const svgEl = container.querySelector('svg');
      if (svgEl) {
        svgEl.setAttribute('role', 'img');
        svgEl.setAttribute('aria-label', 'Campaign living architecture diagram');
        svgEl.style.maxWidth = '100%';
        svgEl.style.height = 'auto';
      }
    } catch {
      if (!container.isConnected) return;
      container.innerHTML = `<div class="cmp-diagram-fallback"><p class="cmp-muted">Could not render Mermaid diagram. Source:</p><pre><code>${esc(text)}</code></pre></div>`;
      onFallback?.();
    } finally {
      staging.remove();
    }
  });
}
