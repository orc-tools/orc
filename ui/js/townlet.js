// Keep compact and expanded Townlet labels consistent with Orc's status dots.
import { createTown } from '/vendor/townlet.js';

const dots = `
  .labels.small .label:not(.loud, .picked, .title) { border-left: none; }
  .labels.small .label:not(.loud, .picked, .title) b::before {
    content: ''; display: inline-block; width: .6em; height: .6em; margin-right: .5em;
    border-radius: 50%; background: var(--tone);
  }
`;

export function mountTown(host, options, styles = '') {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(dots + styles);
  const town = createTown(host, options);
  const shadow = host.querySelector('.townlet').shadowRoot;
  shadow.adoptedStyleSheets = [...shadow.adoptedStyleSheets, sheet];
  return { town, shadow };
}
