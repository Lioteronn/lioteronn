/**
 * Draws the activity card shown on the profile page, from GitHub's public contribution calendar.
 * No dependencies: text is drawn with the outlines in glyphs.json (Outfit, OFL).
 *
 *   GITHUB_TOKEN=… node stats/card.mjs OUTPUT_FOLDER
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const LOGIN = 'Lioteronn';
const DAYS = 91;
const INK = { title: '#ffffff', text: '#a9b8dd', faint: '#6b7aa6', grid: '#22305a', bar: '#38bdf8', idle: '#2a3a66' };
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const glyphs = JSON.parse(readFileSync(new URL('glyphs.json', import.meta.url), 'utf8'));

const round = (v) => Number(v.toFixed(1));
const thousands = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

function text(string, x, y, size, { weight = 'regular', fill = INK.text, anchor = 'start' } = {}) {
  const set = glyphs[weight];
  const chars = [...string].map((c) => set[c] ?? set[' ']);
  const width = (chars.reduce((sum, [advance]) => sum + advance, 0) * size) / 1000;
  let at = 0;
  const shapes = chars.map(([advance, d]) => {
    const shape = d && `<path transform="translate(${at})" d="${d}"/>`;
    at += advance;
    return shape;
  });
  const left = x - (anchor === 'end' ? width : anchor === 'middle' ? width / 2 : 0);
  return `<g fill="${fill}" transform="translate(${round(left)} ${round(y)}) scale(${size / 1000})">${shapes.join('')}</g>`;
}

async function calendar() {
  const to = new Date();
  const from = new Date(to);
  from.setUTCFullYear(from.getUTCFullYear() - 1);
  from.setUTCDate(from.getUTCDate() + 1);
  const query = `query($login: String!, $from: DateTime!, $to: DateTime!) { user(login: $login) { contributionsCollection(from: $from, to: $to) {
    contributionCalendar { totalContributions weeks { contributionDays { date contributionCount } } } } } }`;
  const response = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { authorization: `bearer ${process.env.GITHUB_TOKEN}`, 'content-type': 'application/json' },
    body: JSON.stringify({ query, variables: { login: LOGIN, from: from.toISOString(), to: to.toISOString() } }),
  });
  const body = await response.json();
  const found = body.data?.user?.contributionsCollection?.contributionCalendar;
  if (!found) throw new Error(`GitHub did not return the calendar: ${JSON.stringify(body.errors ?? body).slice(0, 300)}`);
  return { total: found.totalContributions, days: found.weeks.flatMap((w) => w.contributionDays) };
}

function summary({ total, days }) {
  let streak = 0;
  let longest = 0;
  for (const { contributionCount } of days) {
    streak = contributionCount > 0 ? streak + 1 : 0;
    longest = Math.max(longest, streak);
  }
  return { total, longest, active: days.filter((d) => d.contributionCount > 0).length, best: Math.max(...days.map((d) => d.contributionCount)) };
}

/** Daily bars with a couple of guide lines, the months underneath and the best day labelled. */
function chart(days, { x, y, width, height, label }) {
  const top = Math.max(1, ...days.map((d) => d.contributionCount));
  const step = [5, 10, 25, 50, 100, 250, 500].find((s) => top / s <= 3) ?? 1000;
  const pitch = width / days.length;
  const bar = Math.max(1.5, pitch - 2);
  const scale = (v) => (v / top) * height;
  const out = [];
  for (let v = step; v < top * 0.92; v += step) {
    const at = round(y + height - scale(v));
    out.push(`<path d="M${x} ${at}h${width}" stroke="${INK.grid}" stroke-width="1.5"/>`, text(String(v), x - 12, at + label * 0.34, label, { fill: INK.faint, anchor: 'end' }));
  }
  let last = -Infinity;
  days.forEach(({ date, contributionCount: n }, i) => {
    const left = x + i * pitch;
    const tall = n ? Math.max(4, scale(n)) : 2;
    out.push(`<rect x="${round(left + 1)}" y="${round(y + height - tall)}" width="${round(bar)}" height="${round(tall)}" rx="${n ? round(Math.min(2.5, bar / 2)) : 1}" fill="${n ? INK.bar : INK.idle}"/>`);
    if (date.endsWith('-01') && left - last > label * 3) {
      out.push(text(MONTHS[Number(date.slice(5, 7)) - 1], left, y + height + label * 1.55, label, { fill: INK.faint }));
      last = left;
    }
  });
  const peak = days.findIndex((d) => d.contributionCount === top);
  out.push(text(String(top), x + (peak + 0.5) * pitch, y - label * 0.5, label * 1.1, { weight: 'bold', fill: INK.title, anchor: 'middle' }));
  return out.join('');
}

function card(width, height, name, inside) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${name}">
<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0d1326"/><stop offset=".55" stop-color="#101a36"/><stop offset="1" stop-color="#0b1224"/></linearGradient></defs>
<rect x=".75" y=".75" width="${width - 1.5}" height="${height - 1.5}" rx="19" fill="url(#bg)" stroke="#2a3a66" stroke-width="1.5"/>
${inside}
</svg>
`;
}

const data = await calendar();
const s = summary(data);
const recent = data.days.slice(-DAYS);
const name = `Actividad en GitHub: ${thousands(s.total)} contribuciones en el último año, ${s.active} días activos y una racha de ${s.longest} días seguidos`;
const facts = [[s.active, 'días activos'], [s.longest, 'días seguidos'], [s.best, 'en un solo día']];

const wide = card(1280, 330, name, [
  text(thousands(s.total), 60, 138, 104, { weight: 'bold', fill: INK.title }),
  text('contribuciones en el último año', 64, 184, 27),
  ...facts.flatMap(([n, label], i) => [text(thousands(n), 64 + i * 172, 256, 42, { weight: 'bold', fill: INK.title }), text(label, 65 + i * 172, 287, 21)]),
  text('Contribuciones por día, últimas 13 semanas', 672, 62, 21),
  chart(recent, { x: 672, y: 106, width: 548, height: 150, label: 19 }),
].join('\n'));

const narrow = card(720, 660, name, [
  text(thousands(s.total), 44, 138, 120, { weight: 'bold', fill: INK.title }),
  text('contribuciones en el último año', 48, 188, 33),
  ...facts.flatMap(([n, label], i) => [text(thousands(n), 48 + i * 216, 276, 52, { weight: 'bold', fill: INK.title }), text(label, 49 + i * 216, 313, 28)]),
  text('Por día, últimas 13 semanas', 48, 394, 28),
  chart(recent, { x: 96, y: 446, width: 576, height: 140, label: 26 }),
].join('\n'));

const folder = process.argv[2] ?? 'out';
mkdirSync(folder, { recursive: true });
writeFileSync(`${folder}/activity.svg`, wide);
writeFileSync(`${folder}/activity-mobile.svg`, narrow);
console.log(name);
