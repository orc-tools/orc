// Keep the live region and its focused button intact while the user edits.
export function paintLaunchFallback(status, { reason, label, run }, primary) {
  status.classList.remove('keys');
  status.classList.add('blocked');
  let span = status.querySelector('#nc-fallback');
  if (!span) {
    span = document.createElement('span');
    span.id = 'nc-fallback';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'nc-setup-link';
    span.append(document.createElement('span'), ' ', button);
    status.replaceChildren(span);
  }
  span.classList.toggle('nc-primary-step', primary);
  const message = span.firstElementChild;
  const button = span.lastElementChild;
  if (message.textContent !== reason) message.textContent = reason;
  if (button.textContent !== label) button.textContent = label;
  if (label === 'Retry') button.removeAttribute('aria-haspopup');
  else button.setAttribute('aria-haspopup', 'dialog');
  button.onclick = run;
}
