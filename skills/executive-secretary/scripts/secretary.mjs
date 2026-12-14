#!/usr/bin/env node
// The secretary's register: notes, decisions, tasks, meetings and project revisions, kept in secretary/register.json.
// secretary/board.md is rewritten from it after every change, for reading. Both are git-ignored.
//   node secretary.mjs add <note|decision|task|meeting|revision> "<text>" [--project p] [--at "YYYY-MM-DD HH:MM"] [--mins 60]
//        [--due YYYY-MM-DD] [--with "A, B"] [--where place] [--owner who] [--by who asked] [--force]
//   node secretary.mjs update <id> [--text "…"] [any field above] [--why "…"]     the old value stays in the history
//   node secretary.mjs done|cancel|reopen <id> ["what happened"]
//   node secretary.mjs show <id>
//   node secretary.mjs list [type] [--project p] [--find words] [--all]            open ones; --all adds done and cancelled
//   node secretary.mjs brief [--days 7]                                            what needs attention now
// Dates are plain local time, so they sort and compare as text and no time zone can shift a meeting.
import {existsSync, mkdirSync, readFileSync, renameSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const dir = process.env.SECRETARY_DIR ?? join(root, 'secretary'), file = join(dir, 'register.json');
const PREFIX = {note: 'N', decision: 'D', task: 'T', meeting: 'M', revision: 'R'}, TYPES = Object.keys(PREFIX);
const FIELDS = ['text', 'project', 'at', 'mins', 'due', 'with', 'where', 'owner', 'by'];
const VALUED = [...FIELDS, 'why', 'find', 'days'], SWITCHES = ['force', 'all'];

const pad = n => String(n).padStart(2, '0');
const stamp = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
const toDate = s => { const [y, m, d, h = 0, i = 0] = s.split(/[-: ]/).map(Number); return new Date(y, m - 1, d, h, i); };
const now = process.env.SECRETARY_NOW ?? stamp(new Date()), today = now.slice(0, 10);
const plus = (s, days, mins = 0) => { const d = toDate(s); d.setDate(d.getDate() + days); d.setMinutes(d.getMinutes() + mins); return stamp(d); };
const weekday = s => toDate(s).toLocaleDateString('en-GB', {weekday: 'short'});
const endOf = m => plus(m.at, 0, m.mins);

function parse(argv) {
  const words = [], opts = {};
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) { words.push(argv[i]); continue; }
    const name = argv[i].slice(2);
    if (SWITCHES.includes(name)) opts[name] = true;
    else if (VALUED.includes(name)) { if (argv[i + 1] === undefined || argv[i + 1].startsWith('--')) throw Error(`--${name} needs a value.`); opts[name] = argv[++i]; }
    else throw Error(`Unknown option --${name}. Options: ${[...VALUED, ...SWITCHES].map(n => `--${n}`).join(' ')}`);
  }
  return {words, opts};
}

function fieldsFrom(opts) {
  const out = Object.fromEntries(FIELDS.filter(f => opts[f] !== undefined).map(f => [f, opts[f].trim()]));
  if (out.text === '') throw Error('The text is empty.');
  if (out.at && (!/^\d{4}-\d\d-\d\d \d\d:\d\d$/.test(out.at) || stamp(toDate(out.at)) !== out.at)) throw Error(`--at "${out.at}" is not a real "YYYY-MM-DD HH:MM" (24-hour).`);
  if (out.due && (!/^\d{4}-\d\d-\d\d$/.test(out.due) || stamp(toDate(out.due)).slice(0, 10) !== out.due)) throw Error(`--due "${out.due}" is not a real YYYY-MM-DD.`);
  if (out.mins !== undefined) { out.mins = Number(out.mins); if (!Number.isInteger(out.mins) || out.mins < 1) throw Error('--mins must be a whole number of minutes.'); }
  if (out.project) out.project = out.project.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
  return out;
}

const read = () => existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {items: []};
function save(reg) {
  mkdirSync(dir, {recursive: true});
  writeFileSync(`${file}.tmp`, JSON.stringify(reg, null, 2) + '\n'); renameSync(`${file}.tmp`, file);
  writeFileSync(join(dir, 'board.md'), board(reg));
}

function clashes(reg, item) {
  return reg.items.filter(m => m.type === 'meeting' && m.status === 'open' && m.id !== item.id && m.at < endOf(item) && item.at < endOf(m));
}
function checkMeeting(reg, item, force) {
  const hit = clashes(reg, item);
  if (hit.length && !force) throw Error(`Not saved, it clashes with:\n${hit.map(m => '  ' + line(m)).join('\n')}\nAsk the user, then move one or add --force to keep both.`);
}

function line(i) {
  const bits = [i.id];
  if (i.type === 'meeting') bits.push(`${weekday(i.at)} ${i.at}-${endOf(i).slice(11)}`);
  if (i.project) bits.push(`[${i.project}${i.rev ? ` rev ${i.rev}` : ''}]`);
  bits.push(i.text.replace(/\s+/g, ' '));
  const tail = [i.with && `with ${i.with}`, i.where && `at ${i.where}`, i.owner && `owner ${i.owner}`, i.by && `asked by ${i.by}`, i.due && `due ${i.due}`, i.status !== 'open' && i.status, i.result && `result: ${i.result}`].filter(Boolean);
  return bits.join(' ') + (tail.length ? ` (${tail.join('; ')})` : '');
}

function brief(reg, days) {
  const open = reg.items.filter(i => i.status === 'open'), until = plus(today, days).slice(0, 10), of = t => open.filter(i => i.type === t);
  const meetings = of('meeting').sort((a, b) => a.at < b.at ? -1 : 1), due = open.filter(i => i.due && i.type !== 'meeting').sort((a, b) => a.due < b.due ? -1 : 1);
  const late = due.filter(i => i.due < today), soon = due.filter(i => i.due >= today && i.due <= until), shown = new Set([...late, ...soon]);
  const parts = [
    ['Overdue', late.map(line)],
    ['Meetings today', meetings.filter(m => endOf(m) > now && m.at.slice(0, 10) <= today).map(line)],
    [`Meetings to ${until}`, meetings.filter(m => m.at.slice(0, 10) > today && m.at.slice(0, 10) <= until).map(line)],
    ['Meetings held, minutes missing', meetings.filter(m => endOf(m) <= now).map(line)],
    [`Due by ${until}`, soon.map(line)],
    ['Other open revisions', of('revision').filter(i => !shown.has(i)).map(line)],
    ['Other open tasks', of('task').filter(i => !shown.has(i)).map(line)],
  ].filter(([, rows]) => rows.length);
  return `Brief for ${weekday(today)} ${now}\n` + (parts.length ? parts.map(([t, rows]) => `\n${t}\n${rows.map(r => '- ' + r).join('\n')}`).join('\n') : '\nNothing is open.');
}

function board(reg) {
  const section = (title, rows) => `## ${title}\n\n${rows.length ? rows.map(r => '- ' + line(r)).join('\n') : 'None.'}\n`;
  const of = (t, ok) => reg.items.filter(i => i.type === t && ok(i)), open = i => i.status === 'open', closed = i => i.status !== 'open';
  const byDate = (a, b) => (a.at ?? a.due ?? '9') < (b.at ?? b.due ?? '9') ? -1 : 1, recent = rows => rows.slice(-30).reverse();
  return ['# Secretary\'s board', '', `Updated ${now}. Generated from register.json: ask for a change instead of editing this page.`, '',
    section('Meetings', of('meeting', open).sort(byDate)), section('Open revisions', of('revision', open)), section('Open tasks', of('task', open).sort(byDate)),
    section('Decisions (latest 30)', recent(of('decision', i => i.status !== 'cancelled'))), section('Notes (latest 30)', recent(of('note', open))),
    section('Closed (latest 30)', recent(reg.items.filter(i => closed(i) && i.type !== 'decision').sort((a, b) => a.closed < b.closed ? -1 : 1)))].join('\n');
}

function main() {
  const {words: [command, ...rest], opts} = parse(process.argv.slice(2)), reg = read();
  const find = id => { const i = reg.items.find(x => x.id === id?.toUpperCase()); if (!i) throw Error(`No record ${id ?? '(no id given)'}. Run: list --all`); return i; };

  if (command === 'add') {
    const [type, text, ...extra] = rest;
    if (!TYPES.includes(type)) throw Error(`Type must be one of ${TYPES.join(', ')}.`);
    if (!text?.trim() || extra.length) throw Error('Give the text as one quoted argument.');
    const item = {id: '', type, status: 'open', ...fieldsFrom({...opts, text}), created: now, history: []};
    if (type === 'meeting') { if (!item.at) throw Error('A meeting needs --at "YYYY-MM-DD HH:MM".'); item.mins ??= 60; checkMeeting(reg, item, opts.force); }
    if (type === 'revision') {
      if (!item.project) throw Error('A revision needs --project.');
      item.rev = 1 + Math.max(0, ...reg.items.filter(i => i.type === 'revision' && i.project === item.project).map(i => i.rev));
    }
    item.id = PREFIX[type] + (1 + reg.items.filter(i => i.type === type).length);
    reg.items.push(item); save(reg); console.log('Saved ' + line(item));
  } else if (command === 'update') {
    const item = find(rest[0]), next = fieldsFrom(opts), changed = Object.keys(next).filter(k => next[k] !== item[k]);
    if (rest.length > 1) throw Error('Put new text after --text.');
    if (!changed.length) throw Error('Nothing to change.');
    if (item.type === 'revision' && changed.includes('project')) throw Error('A revision keeps its project: cancel it and add a new one.');
    if (item.type === 'meeting') checkMeeting(reg, {...item, ...next}, opts.force || item.status !== 'open' || !changed.some(k => k === 'at' || k === 'mins'));
    item.history.push({on: now, was: Object.fromEntries(changed.map(k => [k, item[k] ?? null])), ...(opts.why ? {why: opts.why} : {})});
    Object.assign(item, next); save(reg); console.log('Updated ' + line(item));
  } else if (['done', 'cancel', 'reopen'].includes(command)) {
    const item = find(rest[0]), status = {done: 'done', cancel: 'cancelled', reopen: 'open'}[command], why = rest.slice(1).join(' ');
    if (item.status === status) throw Error(`${item.id} is already ${status}.`);
    if (command === 'done' && item.type === 'revision' && !why) throw Error('Say what was changed: done <id> "<what changed>"');
    if (command === 'reopen' && item.type === 'meeting') checkMeeting(reg, item, opts.force);
    item.history.push({on: now, was: {status: item.status, result: item.result ?? null}, ...(why ? {why} : {})});
    item.status = status; delete item.result; delete item.closed;
    if (status !== 'open') { item.closed = now; if (why) item.result = why; }
    save(reg); console.log('Updated ' + line(item));
  } else if (command === 'show') console.log(JSON.stringify(find(rest[0]), null, 2));
  else if (command === 'list') {
    const [type] = rest, {project} = fieldsFrom({project: opts.project}), q = opts.find?.toLowerCase();
    if (type && !TYPES.includes(type)) throw Error(`Type must be one of ${TYPES.join(', ')}.`);
    const rows = reg.items.filter(i => (!type || i.type === type) && (!project || i.project === project) && (opts.all || i.status === 'open') && (!q || JSON.stringify(i).toLowerCase().includes(q)));
    console.log(rows.length ? rows.map(line).join('\n') : 'Nothing found.');
  } else if (command === 'brief') {
    const days = Number(opts.days ?? 7); if (!Number.isInteger(days) || days < 0) throw Error('--days must be a whole number.');
    console.log(brief(reg, days));
  } else throw Error('Commands: add, update, done, cancel, reopen, show, list, brief. The top of this file explains each.');
}
try { main(); } catch (error) { console.error(error.message); process.exit(1); }
