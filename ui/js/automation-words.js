// When an automation starts, in the same words on the Automations page and on the cards it has in a Chat.

// Imports nothing, so tests load it in Node.
export const github = { ci: 'A GitHub Actions check fails', review: 'The author pushes commits',
  feedback: 'New review comments', main: 'CI fails after I merge' };
export const runEvents = {plan: 'Plan ready', completed: 'Run completed', failed: 'Run failed', merged: 'Run merged', attention: 'Needs input'};

export const every = minutes => minutes % 1440 === 0 ? (minutes === 1440 ? 'day' : `${minutes / 1440} days`)
  : minutes % 60 === 0 ? (minutes === 60 ? 'hour' : `${minutes / 60} hours`) : `${minutes} minutes`;

// The time, after its day unless that is today.
export function clock(at) {
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return '';
  const day = date.toDateString() === new Date().toDateString() ? ''
    : date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) + ', ';
  return day + date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}

export function watched(check = {}) {
  if (check.type === 'command') return 'the command succeeds';
  const pull = check.repo ? `${check.repo}#${check.number}`
    : (check.url || '').replace(/^https:\/\/github\.com\//, '').replace('/pull/', '#');
  return `${pull || 'a pull request'} merges`;
}

const daysText = days => days.length === 7 ? 'Daily' : days.join() === 'mon,tue,wed,thu,fri' ? 'Weekdays' : days.map(d => d[0].toUpperCase() + d.slice(1)).join(', ');
export function when(rule) {
  const t = rule.trigger;
  if (t.type === 'watch') return `Every ${every(t.minutes)} until ${watched(t.check)}`;
  if (t.type === 'lifecycle') return t.events.length === Object.keys(runEvents).length
    ? 'All run events' : t.events.map(key => runEvents[key]).join(', ') || 'Choose an event';
  if (t.type === 'meeting') return `${t.minutes} min before ${rule.filters[0]?.value === '1:1' && !rule.filters[0].exclude ? 'a 1:1' : 'a meeting'}`;
  if (t.type === 'days') return `${daysText(t.days)} at ${t.times.join(', ')}${t.everyWeeks > 1 ? `, every ${t.everyWeeks} weeks` : ''}`;
  if (t.type === 'every') return `Every ${every(t.minutes)}${t.from ? `, ${daysText(t.days).replace(/^(?:Daily|Weekdays)$/, word => word.toLowerCase())} ${t.from} to ${t.to}` : ''}`;
  if (t.type === 'once') return 'Once';
  if (t.type === 'slack') return t.channel ? `A message arrives in #${t.channel}` : 'Choose a channel';
  if (t.type === 'mention') return t.channel ? `Somebody tags me in #${t.channel}` : 'Choose a channel';
  if (t.type === 'issue') {
    const at = t.teamName || t.team, [event, more] = t.events;
    return !at ? 'Choose a team' : !event ? 'Choose what happens to an issue' : more ? `An issue in ${at} changes`
      : {created: `An issue is created in ${at}`, status: `The status of an issue in ${at} changes`, assigned: `An issue in ${at} is assigned to me`, comment: `Somebody comments in ${at}`}[event];
  }
  return github[t.type] || t.label;
}
