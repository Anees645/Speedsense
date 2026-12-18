export const state = {
  user: null, demo: false, today: '', month: '', page: 'overview', data: null,
  chart: 'daily', filters: { search: '', type: '', category: '', order: 'newest' }, pageNumber: 1
};
export const $ = sel => document.querySelector(sel);
export const esc = value => String(value ?? '').replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const num = n => Math.round(n).toLocaleString('en-US');
export const money = n => (n < 0 ? '−' : '') + 'Rs ' + num(Math.abs(n));
export const pct = (part, total) => total ? Math.round(part * 100 / total) : 0;
export const icon = (name, size = 18) =>
  `<i data-lucide="${name}" width="${size}" height="${size}" aria-hidden="true"></i>`;
export const icons = () => window.lucide.createIcons({ attrs: { 'stroke-width': 1.85 } });
export const brand = `<div class="brand"><img src="/brand.svg" width="37" height="37" alt="">SpendSense</div>`;
export const byId = id => state.data.categories.find(c => c._id === id);
export const isoMonth = day => day.slice(0, 7);
export const lastDay = () => new Date(Date.UTC(+state.month.slice(0,4), +state.month.slice(5), 0)).toISOString().slice(0,10);
export const selectedDate = () => state.month < isoMonth(state.today) ? lastDay() : state.today;
export function dateText(value, options = { day: 'numeric', month: 'short' }) {
  return new Date(value).toLocaleDateString('en-GB', { timeZone: 'UTC', ...options });
}
export const monthText = (key = state.month, short = false) =>
  dateText(key + '-01', { month: short ? 'short' : 'long', year: 'numeric' });
export function shiftMonth(n) {
  const [y, m] = state.month.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
}
export const catBadge = c => `<span class="badge-icon" style="--tone:${c.color}">${icon(c.icon, 18)}</span>`;
export const bar = (percent, color = 'var(--purple)') =>
  `<div class="track"><div style="width:${Math.min(100, Math.max(0, percent))}%;background:${color}"></div></div>`;
export const action = (id, text, symbol = '', className = 'btn', extra = '') =>
  `<button type="button" class="${className}" data-action="${id}" ${extra}>${symbol ? icon(symbol, 17) : ''}${text}</button>`;
export const iconButton = (id, title, symbol, extra = '') =>
  action(id, '', symbol, 'icon-btn', `aria-label="${title}" title="${title}" ${extra}`);
export const jump = (page, label) => `<a class="text-link" href="#${page}">${label} ${icon('arrow-up-right', 15)}</a>`;
export const empty = (symbol, title, note, buttons = '') => `<div class="empty">
  ${icon(symbol, 28)}<h3>${title}</h3><p>${note}</p>${buttons}</div>`;
export function progress(goal) {
  return `<div class="spread"><b class="truncate">${esc(goal.goalName)}</b><span class="muted">${pct(goal.currentAmount, goal.targetAmount)}%</span></div>
    ${bar(pct(goal.currentAmount, goal.targetAmount))}
    <div class="spread sub"><span>${money(goal.currentAmount)} saved</span><span>${money(goal.targetAmount)}</span></div>`;
}
let toastTimer;
export function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 3500);
}
export async function request(path, method = 'GET', body) {
  const res = await fetch('/api/' + path, {
    method, headers: { 'Content-Type': 'application/json' },
    body: method === 'GET' ? undefined : JSON.stringify(body ?? {})
  });
  const data = await res.json();
  if (!res.ok) {
    if (res.status === 401 && state.user) window.dispatchEvent(new Event('session-ended'));
    throw Error(data.error || 'Could not complete the request.');
  }
  return data;
}
