import mongoose from 'mongoose';

export class AppError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}
export function check(condition, message, status) {
  if (!condition) throw new AppError(message, status);
}
export function clean(value, length, label, optional = false) {
  if (optional && value == null) return '';
  check(typeof value === 'string', 'Check the ' + label + '.');
  const s = value.trim();
  check((optional || s.length) && s.length <= length, 'Check the ' + label + ' (up to ' + length + ' characters).');
  return s;
}
export function objectId(value) {
  check(typeof value === 'string' && /^[0-9a-f]{24}$/i.test(value), 'Invalid record ID.');
  return new mongoose.Types.ObjectId(value);
}
export function rupees(value, allowZero = false) {
  check(Number.isSafeInteger(value) && value >= (allowZero ? 0 : 1) && value <= 1_000_000_000,
    'Enter a valid whole-rupee amount up to Rs 1,000,000,000.');
  return value;
}
export function today() {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Karachi', year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(new Date());
}
export function parseDay(value) {
  check(typeof value === 'string' && /^(20\d\d|2100)-\d\d-\d\d$/.test(value), 'Enter a valid date.');
  const date = new Date(value + 'T00:00:00Z');
  check(Number.isFinite(+date) && date.toISOString().slice(0, 10) === value, 'That date does not exist.');
  return date;
}
export function period(key, now = today()) {
  check(typeof key === 'string' && /^(20\d\d|2100)-(0[1-9]|1[0-2])$/.test(key), 'Choose a valid month.');
  const [year, month] = key.split('-').map(Number);
  const start = new Date(Date.UTC(year, month - 1, 1));
  const next = new Date(Date.UTC(year, month, 1));
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const current = key === now.slice(0, 7);
  const elapsed = current ? +now.slice(8) : key < now.slice(0, 7) ? days : 0;
  const previous = new Date(Date.UTC(year, month - 2, 1));
  const priorDays = new Date(Date.UTC(year, month - 1, 0)).getUTCDate();
  const compareDays = current ? Math.min(priorDays, elapsed) : elapsed ? priorDays : 0;
  const previousEnd = new Date(Date.UTC(year, month - 2, compareDays + 1));
  return { key, year, month, start, next, days, current, elapsed, previous, priorDays, previousEnd,
    baseline: new Date(Date.UTC(year, month - 4, 1)) };
}
