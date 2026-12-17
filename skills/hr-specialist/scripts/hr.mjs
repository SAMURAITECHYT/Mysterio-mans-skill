#!/usr/bin/env node
// HR specialist helpers: Saudi Labor Law calculations shown step by step, and a document-expiry tracker.
// The tracker lives in hr/tracker.json (git-ignored: employee data is private).
//   node hr.mjs eosb --wage <monthly SAR> --from YYYY-MM-DD --to YYYY-MM-DD [--reason end|resign]
//   node hr.mjs overtime --basic <monthly basic> --wage <monthly total> --hours <n>
//   node hr.mjs leave --from <join date> [--to YYYY-MM-DD] [--taken <days>]
//   node hr.mjs track add "<employee>" <iqama|passport|licence|insurance|contract|other> YYYY-MM-DD [--note "…"]
//   node hr.mjs track list [--days 60] [--all]
//   node hr.mjs track done <id> ["what was renewed"]
// Rules used (check them against hrsd.gov.sa before relying on a figure; they are printed with every result):
//   EOSB Art. 84: half a month's wage per year for the first 5 years, a full month per year after, part years pro rata.
//   Art. 85 resignation: under 2 years nothing, 2-5 years one third, 5-10 years two thirds, 10+ years in full.
//   Overtime Art. 107: hourly wage plus 50% of the hourly basic wage. Hourly = monthly / 30 / 8.
//   Annual leave Art. 109: 21 days a year, 30 days once the employee has 5 years of service.
import {existsSync, mkdirSync, readFileSync, renameSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const dir = process.env.HR_DIR ?? join(root, 'hr'), file = join(dir, 'tracker.json');
const KINDS = ['iqama', 'passport', 'licence', 'insurance', 'contract', 'other'];

const [cmd, ...rest] = process.argv.slice(2);
const opts = {}, args = [];
for (let i = 0; i < rest.length; i++) {
  if (rest[i].startsWith('--')) opts[rest[i].slice(2)] = rest[i + 1]?.startsWith('--') || rest[i + 1] === undefined ? true : rest[++i];
  else args.push(rest[i]);
}
const fail = msg => { console.error(msg); process.exit(1); };
const num = (k) => { const v = Number(opts[k]); if (!Number.isFinite(v) || v < 0) fail(`--${k} needs a number`); return v; };
const day = (s, k) => { if (!/^\d{4}-\d{2}-\d{2}$/.test(s ?? '')) fail(`${k} needs a date as YYYY-MM-DD`); const d = new Date(s + 'T00:00:00Z'); if (isNaN(d)) fail(`${k}: not a real date`); return d; };
const today = () => new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00Z');
const sar = n => 'SAR ' + n.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2});
const years = (a, b) => (b - a) / 86400000 / 365;
const table = rows => { const w = Math.max(...rows.map(r => r[0].length)); for (const [a, b] of rows) console.log(`  ${a.padEnd(w)}  ${b}`); };
const check = rules => console.log(`\nRule: ${rules}. Confirm it is current on hrsd.gov.sa before using the figure.`);

if (cmd === 'eosb') {
  const wage = num('wage'), from = day(opts.from, '--from'), to = day(opts.to, '--to');
  if (to <= from) fail('--to must be after --from');
  const reason = opts.reason ?? 'end';
  if (!['end', 'resign'].includes(reason)) fail('--reason is end or resign');
  const y = years(from, to), first = Math.min(y, 5), after = Math.max(y - 5, 0);
  const full = first * wage / 2 + after * wage;
  const share = reason === 'end' ? 1 : y < 2 ? 0 : y < 5 ? 1 / 3 : y < 10 ? 2 / 3 : 1;
  console.log(`End-of-service benefit (${reason === 'end' ? 'contract ended by employer or expiry' : 'resignation'})\n`);
  table([
    ['Service', `${opts.from} to ${opts.to} = ${y.toFixed(3)} years`],
    ['Monthly wage used', sar(wage)],
    ['First 5 years', `${first.toFixed(3)} × ${sar(wage)} ÷ 2 = ${sar(first * wage / 2)}`],
    ['After 5 years', `${after.toFixed(3)} × ${sar(wage)} = ${sar(after * wage)}`],
    ['Full award', sar(full)],
    ...(reason === 'resign' ? [['Resignation share', share === 0 ? 'none (under 2 years)' : share === 1 ? 'full (10+ years)' : share < 0.5 ? 'one third (2-5 years)' : 'two thirds (5-10 years)']] : []),
    ['Payable', sar(full * share)],
  ]);
  check('Saudi Labor Law Art. 84' + (reason === 'resign' ? ' and Art. 85' : '') + '; the wage is the last actual wage (basic plus regular allowances)');
} else if (cmd === 'overtime') {
  const basic = num('basic'), wage = num('wage'), hours = num('hours');
  if (basic > wage) fail('--basic cannot be more than --wage (the full monthly wage)');
  const hw = wage / 240, hb = basic / 240, rate = hw + hb / 2;
  console.log('Overtime\n');
  table([
    ['Hourly wage', `${sar(wage)} ÷ 30 ÷ 8 = ${sar(hw)}`],
    ['Hourly basic', `${sar(basic)} ÷ 30 ÷ 8 = ${sar(hb)}`],
    ['Overtime rate', `${sar(hw)} + 50% × ${sar(hb)} = ${sar(rate)} per hour`],
    ['Overtime pay', `${hours} h × ${sar(rate)} = ${sar(hours * rate)}`],
  ]);
  check('Saudi Labor Law Art. 107');
} else if (cmd === 'leave') {
  const from = day(opts.from, '--from'), to = opts.to ? day(opts.to, '--to') : today(), taken = opts.taken ? num('taken') : 0;
  if (to <= from) fail('--to must be after --from');
  const y = years(from, to), first = Math.min(y, 5), after = Math.max(y - 5, 0);
  const earned = first * 21 + after * 30;
  console.log('Annual leave earned\n');
  table([
    ['Service', `${opts.from} to ${to.toISOString().slice(0, 10)} = ${y.toFixed(3)} years`],
    ['First 5 years', `${first.toFixed(3)} × 21 days = ${(first * 21).toFixed(1)} days`],
    ['After 5 years', `${after.toFixed(3)} × 30 days = ${(after * 30).toFixed(1)} days`],
    ['Earned', `${earned.toFixed(1)} days`],
    ['Taken', `${taken} days`],
    ['Balance', `${(earned - taken).toFixed(1)} days`],
  ]);
  check('Saudi Labor Law Art. 109; leave encashment on exit is the balance × monthly wage ÷ 30');
} else if (cmd === 'track') {
  const load = () => existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {next: 1, items: []};
  const save = data => { mkdirSync(dir, {recursive: true}); writeFileSync(file + '.tmp', JSON.stringify(data, null, 2)); renameSync(file + '.tmp', file); };
  const [sub, ...a] = args, data = load();
  if (sub === 'add') {
    const [who, kind, expires] = a;
    if (!who) fail('track add "<employee>" <kind> YYYY-MM-DD');
    if (!KINDS.includes(kind)) fail(`kind is one of ${KINDS.join(', ')}`);
    day(expires, 'expiry');
    const item = {id: 'E' + data.next++, who, kind, expires, note: opts.note ?? '', open: true, added: today().toISOString().slice(0, 10)};
    data.items.push(item); save(data);
    console.log(`${item.id}  ${who} · ${kind} expires ${expires}`);
  } else if (sub === 'done') {
    const item = data.items.find(i => i.id === a[0]);
    if (!item) fail(`no item ${a[0]}`);
    item.open = false; item.closed = today().toISOString().slice(0, 10); item.outcome = a[1] ?? ''; save(data);
    console.log(`${item.id} closed`);
  } else if (sub === 'list' || !sub) {
    const horizon = opts.days ? num('days') : 60, now = today();
    const rows = data.items.filter(i => opts.all || i.open)
      .map(i => ({...i, left: Math.round((new Date(i.expires + 'T00:00:00Z') - now) / 86400000)}))
      .filter(i => opts.all || i.left <= horizon).sort((x, y) => x.left - y.left);
    if (!rows.length) { console.log(`Nothing expires in the next ${horizon} days.`); process.exit(0); }
    for (const i of rows) {
      const flag = !i.open ? 'closed' : i.left < 0 ? 'EXPIRED' : i.left <= 7 ? 'RED 7d' : i.left < 30 ? 'RED' : i.left < 60 ? 'AMBER' : 'ok';
      console.log(`${i.id.padEnd(5)} ${flag.padEnd(8)} ${String(i.left).padStart(4)}d  ${i.expires}  ${i.kind.padEnd(9)} ${i.who}${i.note ? '  · ' + i.note : ''}`);
    }
  } else fail('track add | list | done');
} else {
  console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 16).map(l => l.replace(/^\/\/ ?/, '')).join('\n'));
  process.exit(cmd ? 1 : 0);
}
