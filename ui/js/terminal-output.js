// What a command Chat typed into a terminal printed, read back from the tab's
// text for the message box. Pure, so every shell's prompt can be tested.

const KEPT_LINES = 200;
// The server refuses a message over 12,000 characters, and the user adds to this one.
const KEPT_CHARS = 10000;

// Orc's terminals hand over plain text; a plugin's may leave its codes in.
const TERMINAL_CODES = /\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b\[[0-?]*[ -/]*[@-~]|\x1b[ -/]*[0-~]|[\x00-\x08\x0b-\x1f\x7f]/g;

const plain = text => String(text || '').replace(/\r\n/g, '\n').replace(TERMINAL_CODES, '');

// A shell can draw a tab as spaces, so any run of space matches any other.
function shownAs(line) {
  return line.trim().split(/\s+/).map(word => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+');
}

// Every place the whole command shows, with the prompt before it. A prompt
// drawn on the right, such as an exit code, sits well clear of the first line.
function showings(lines, command) {
  const [first, ...rest] = command.trim().split('\n').filter(line => line.trim());
  const start = new RegExp(`^(|.*\\s)${shownAs(first)}(?:\\s{2,}.*)?$`);
  const following = rest.map(line => new RegExp(`^\\s*${shownAs(line)}\\s*$`));
  const found = [];
  lines.forEach((line, index) => {
    const match = start.exec(line);
    if (!match) return;
    // A blank line in the command is still one on screen.
    let end = index + 1;
    for (const wanted of following) {
      while (end < lines.length && !lines[end].trim()) end += 1;
      if (end >= lines.length || !wanted.test(lines[end])) return;
      end += 1;
    }
    found.push({ start: index, end, prompt: match[1].trim() });
  });
  return found;
}

const SYMBOL = /[^\x00-\x7f]/;
// What a prompt opens with, up to its folder: `me@mac:`, `~`, `[me@mac`.
const opening = prompt => /^[^\s:~/]*[:~/]?/.exec(prompt)[0];

// Whether `line` is the shell waiting again, with or without something typed.
// Its folder or git branch can have changed. A symbol such as ❯ or ➜ marks a
// prompt by itself. A lone % or $ also ends plain output, so there the start
// has to match too.
function isPrompt(line, prompt) {
  if (!prompt) return false;
  if (line === prompt || line.startsWith(`${prompt} `)) return true;
  const was = prompt.split(/\s+/);
  const now = line.trim();
  if (SYMBOL.test(was[0]) && now.split(/\s/)[0] === was[0]) return true;
  // Without a prompt on the right.
  const left = now.split(/\s{2,}/)[0];
  if (SYMBOL.test(was.at(-1)) && left.split(' ').at(-1) === was.at(-1)) return true;
  return opening(left) === opening(prompt) && left.at(-1) === prompt.at(-1) && /[^\w\s]/.test(left.at(-1));
}

function trimBlank(lines) {
  const shown = lines.map(line => Boolean(line.trim()));
  return shown.includes(true) ? lines.slice(shown.indexOf(true), shown.lastIndexOf(true) + 1) : [];
}

function outputAfter(lines, showing, opened) {
  let output = trimBlank(lines.slice(showing.end));
  if (!output.length || !isPrompt(output.at(-1), showing.prompt)) return output;
  output = trimBlank(output.slice(0, -1));
  // The first lines of a prompt that takes several, as the tab opened with it.
  for (let above = opened.length - 1; above >= 0 && output.length && output.at(-1) === opened[above]; above -= 1) {
    output.pop();
  }
  return trimBlank(output);
}

// What `command` printed the last time it was typed in `screen`, the tab's
// text. The whole tab when the command has scrolled away or a program cleared
// it, and '' when that last time has printed nothing.
export function commandOutput(screen, command) {
  const lines = plain(screen).split('\n').map(line => line.trimEnd());
  const found = showings(lines, command);
  if (!found.length) return trimBlank(lines).join('\n');
  // Higher up, the lines above the command are what an earlier one printed.
  const opened = found[0].start <= 3 ? trimBlank(lines.slice(0, found[0].start)) : [];
  // What a command prints can name the command too, but not at the prompt.
  const { prompt } = found.find(showing => showing.prompt) || found[0];
  const typed = found.filter(showing => isPrompt(showing.prompt, prompt));
  return outputAfter(lines, typed.at(-1) || found[0], opened).join('\n');
}

// `text` as a code block for the message box: its end, where a failure shows,
// when there is too much of it.
export function outputMessage(text, { lines = KEPT_LINES } = {}) {
  const whole = trimBlank(plain(text).split('\n')).join('\n').trimEnd();
  let kept = whole.split('\n').slice(-lines).join('\n');
  if (kept.length > KEPT_CHARS) {
    kept = kept.slice(-KEPT_CHARS);
    // Whole lines, unless one line fills it all.
    if (kept.includes('\n')) kept = kept.slice(kept.indexOf('\n') + 1);
  }
  const count = kept.split('\n').length;
  const note = kept === whole ? ''
    : count === 1 ? 'The end of the output:\n' : `The last ${count} lines of the output:\n`;
  const fence = '`'.repeat(Math.max(3, ...Array.from(kept.matchAll(/`+/g), run => run[0].length + 1)));
  return `${note}${fence}\n${kept}\n${fence}\n`;
}
