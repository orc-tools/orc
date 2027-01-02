// One classic script for the inspector's isolated world. esbuild inlines the
// dynamic import so axe only starts on request, with no script or network load.
export { rgb } from 'culori/css';
export { formatHex, wcagContrast } from 'culori/fn';

export async function audit() {
  const { default: axe } = await import('axe-core');
  axe.configure({ allowedOrigins: [] });
  return axe.run(document, { iframes: false, preload: false, elementRef: true, resultTypes: ['violations'] });
}
