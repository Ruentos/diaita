// Dates = chaînes locales 'YYYY-MM-DD'. Jamais toISOString() (qui passe en UTC).
const pad = n => String(n).padStart(2, '0');

export function todayKey(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Midi local : évite les décalages aux changements d'heure. */
export function parseKey(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
}

export function addDays(key, n) {
  const d = parseKey(key);
  d.setDate(d.getDate() + n);
  return todayKey(d);
}

export function daysBetween(a, b) {
  return Math.round((parseKey(b) - parseKey(a)) / 86400000);
}

export function weekdayOf(key) { return parseKey(key).getDay(); }

/** Semaine du lundi au dimanche. */
export function weekRange(key) {
  const shift = (weekdayOf(key) + 6) % 7;
  const from = addDays(key, -shift);
  return { from, to: addDays(from, 6) };
}

export function monthRange(key) {
  const d = parseKey(key);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0, 12);
  return { from: `${key.slice(0, 7)}-01`, to: todayKey(last) };
}

/** Liste des dates de from à to inclus. */
export function eachDay(from, to) {
  const out = [];
  for (let k = from; k <= to; k = addDays(k, 1)) out.push(k);
  return out;
}

const DAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
export const dayName = key => DAYS[weekdayOf(key)];
export function longDate(key) {
  const d = parseKey(key);
  return `${DAYS[d.getDay()][0].toUpperCase()}${DAYS[d.getDay()].slice(1)} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
}
export function shortDate(key) {
  const d = parseKey(key);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

let counter = 0;
export function uid() {
  return Date.now().toString(36) + (counter++).toString(36) + Math.random().toString(36).slice(2, 7);
}
