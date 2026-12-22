// The commands in a code block of several lines, ready to paste at a shell's
// prompt. With `$ ` prompts the block is a session, and '' when that shows
// output too, which a shell would run as commands.
export function shellLines(block) {
  if (!/^\$\s/.test(block)) return withoutComments(block).trim();
  const lines = block.split('\n');
  const commands = lines.every((line, i) => !line.trim() || /^\$\s/.test(line) || lines[i - 1]?.endsWith('\\'));
  return commands ? withoutComments(lines.map(line => line.replace(/^\$\s+/, '')).join('\n')).trim() : '';
}

// zsh runs a `#` typed at its prompt as a command, and an apostrophe in a
// comment would swallow the lines below it. A here-document's `#` is its text.
function withoutComments(script) {
  if (/(^|[^<])<<-?\s*['"\\]?[A-Za-z_]/.test(script)) return script;
  let kept = '';
  let quote = '';
  // Only a `#` that starts a word starts a comment.
  let between = true;
  for (let i = 0; i < script.length; i += 1) {
    const ch = script[i];
    if (ch === '\\' && quote !== "'") {
      i += 1;
      kept += ch + (script[i] ?? '');
      between = false;
      continue;
    }
    if (quote) {
      if (ch === quote) quote = '';
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '#' && between) {
      while (i + 1 < script.length && script[i + 1] !== '\n') i += 1;
      const start = kept.lastIndexOf('\n') + 1;
      // A line that was only a comment goes with its line break.
      if (kept.slice(start).trim()) kept = kept.trimEnd();
      else { kept = kept.slice(0, start); i += 1; }
      continue;
    }
    kept += ch;
    between = !quote && /\s/.test(ch);
  }
  return kept;
}
