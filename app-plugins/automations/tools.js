// The servers in MCP client and their tools, for the blocks that use one. A server
// says which of its tools only read: MCP lookup has those, and MCP action the others.
import { e, options, picker, select } from './rules.js';

// `kept` has what Orc was told when it asked: the servers under '', and the tools of
// each one under its ID. Until then, and after a refusal, what a block saved shows.
const listed = {
  server: (action, kept) => (kept['']?.servers || []).map(({id, name}) => [id, name]),
  tool: ({type, server}, kept) => (kept[server]?.tools || []).filter(tool => tool.reads === (type === 'lookup')).map(({name, title}) => [name, title]),
};
function rows(kind, action, kept) {
  const all = listed[kind](action, kept), saved = action[kind];
  if (saved && !all.some(([value]) => value === saved)) all.unshift([saved, action[kind + 'Name'] || saved]);
  return Object.fromEntries([['', `Choose a ${kind}`], ...all]);
}

export const toolPickers = (path, action, kept) => `<div class="pair">${select('Server', path + '.server', rows('server', action, kept), action.server, false, 'data-tools="server"')}
  ${picker('Tool', path + '.tool', rows('tool', action, kept), action.tool, `data-tools="tool" ${action.server ? '' : 'disabled'}`)}</div>`;

// Their rows again, once there is an answer, and what an open list says meanwhile.
export function relistTools(el, action, kept) {
  const kind = el.dataset.tools, at = kind === 'tool' ? action.server : '', asked = kept[at];
  if (asked) el.innerHTML = options(rows(kind, action, kept), action[kind]);
  el.setCustomSelectStatus?.(asked ? asked.why || '' : `Looking in ${at ? action.serverName : 'MCP client'}…`, !asked);
}

// What else a pick changes: the name kept beside it, and what the tool before it was given.
export function pickedTool(el, action) {
  action[el.dataset.tools + 'Name'] = el.value && el.selectedOptions[0].textContent.trim();
  if (el.dataset.tools === 'server') Object.assign(action, {tool: '', toolName: ''});
  action.inputs = [];
}

export const toolOf = ({server, tool}, kept) => kept[server]?.tools?.find(one => one.name === tool);

// What goes into a block's tool, in the tool's own order, each with the words it had.
export function fitInputs(action, kept) {
  const had = Object.fromEntries(action.inputs.map(({key, text}) => [key, text])), tool = toolOf(action, kept);
  if (tool) action.inputs = tool.inputs.map(({key, label}) => ({key, label, text: had[key] || ''}));
}

// What the tool does and when it runs, or what stands in its way.
function about({type, server, serverName, tool, toolName}, kept) {
  const asked = kept[server], found = toolOf({server, tool}, kept), reads = type === 'lookup';
  if (!asked) return `Looking in ${serverName}…`;
  if (found && !reads) return `${found.about} It may change something, so it waits for your press.`;
  if (found?.reads) return `${found.about} ${serverName} says it only reads, so it runs by itself.`;
  if (found) return `${serverName} doesn’t say that ${toolName} only reads, so it can’t run by itself. Use MCP action, which waits for your press.`;
  if (tool) return `${serverName} no longer has ${toolName}. Choose another tool.`;
  if (asked.tools.some(one => one.reads === reads)) return '';
  if (!asked.tools.length) return `${serverName} has no tools yet.`;
  return reads ? `No tool in ${serverName} says it only reads, so use MCP action.` : `Every tool in ${serverName} only reads, so use MCP lookup.`;
}
export function toolNote(action, kept) {
  const why = kept['']?.why || kept[action.server]?.why, said = !why && action.server && about(action, kept);
  if (why) return `<div class="connect"><span>${e(why)}</span><a href="#mcp-client">Open MCP client</a></div>`;
  return said ? `<small>${e(said)}</small>` : '';
}
