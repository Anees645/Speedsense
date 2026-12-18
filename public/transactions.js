import { state, esc, $, money, num, icon, action, catBadge, byId, dateText, empty, icons } from './ui.js';

export function categoryOf(row) {
  if (row.type === 'income') return { categoryName: 'Income', color: '#189376', icon: 'arrow-down-left' };
  if (row.type === 'saving') return { categoryName: 'Savings', color: '#7354e8', icon: 'piggy-bank' };
  return byId(row.categoryId);
}
export function transactionRows(rows, short = false) {
  if (!rows.length) return empty('receipt-text', 'No transactions here', short ? 'Your most recent entries will appear here.' : 'Try another month or change the filters.');
  return `<div class="tx-list ${short ? 'recent-list' : ''}">${rows.map(row => {
    const c = categoryOf(row);
    return `<button class="tx-row" data-action="edit-tx" data-id="${row._id}">
      ${catBadge(c)}
      <span class="tx-name"><b class="truncate">${esc(row.description)}</b>
        <small class="truncate">${esc(c.categoryName)}${!short && row.merchant ? ' · ' + esc(row.merchant) : ''}</small></span>
      <span class="tx-date">${dateText(row.transactionDate)}</span>
      ${short ? '' : `<span class="tx-pay">${esc(row.paymentMethod)}</span>`}
      <b class="tx-amount ${row.type}">${row.type === 'expense' ? '−' : row.type === 'income' ? '+' : '↗ '}${money(row.amount)}</b>
      ${short ? '' : icon('chevron-right',16)}</button>`;
  }).join('')}</div>`;
}
export function options(rows, selected) {
  return rows.map(([value, label]) => `<option value="${esc(value)}" ${selected === value ? 'selected' : ''}>${esc(label)}</option>`).join('');
}
export function filtered() {
  const f = state.filters;
  const rows = state.data.transactions.filter(row =>
    (!f.type || row.type === f.type) && (!f.category || row.categoryId === f.category) &&
    [row.description, row.merchant, row.paymentMethod, categoryOf(row).categoryName, ...row.tags]
      .join(' ').toLowerCase().includes(f.search.toLowerCase().trim()));
  if (f.order === 'oldest') rows.reverse();
  if (f.order === 'largest') rows.sort((a,b) => b.amount - a.amount);
  return rows;
}
export function updateResults() {
  const rows = filtered();
  const max = Math.max(1, Math.ceil(rows.length / 10));
  state.pageNumber = Math.min(state.pageNumber, max);
  const skip = (state.pageNumber - 1) * 10;
  $('#results').innerHTML = `<div class="spread results-head"><b>${num(rows.length)} ${rows.length === 1 ? 'entry' : 'entries'}</b>
    ${action('clear-filters', 'Clear filters', '', 'text-link')}</div>
    ${transactionRows(rows.slice(skip, skip+10))}
    ${max > 1 ? `<div class="pagination">${action('prev-page','Previous','chevron-left','btn secondary',state.pageNumber === 1 ? 'disabled' : '')}
    <span>${state.pageNumber} / ${max}</span>${action('next-page','Next','chevron-right','btn secondary',state.pageNumber === max ? 'disabled' : '')}</div>` : ''}`;
  icons();
}
export function transactionsPage() {
  const f = state.filters;
  return `<section class="card section">
    <div class="filters"><label class="search">${icon('search',18)}
      <input type="search" id="search" aria-label="Search transactions" placeholder="Search purchases, shops, tags…" value="${esc(f.search)}"></label>
      <select aria-label="Type" id="type-filter">${options([['','All types'],['expense','Expenses'],['income','Income'],['saving','Savings']], f.type)}</select>
      <select aria-label="Category" id="category-filter">${options([['','All categories'],...state.data.categories.map(c => [c._id,c.categoryName])],f.category)}</select>
      <select aria-label="Sort" id="sort-filter">${options([['newest','Newest first'],['oldest','Oldest first'],['largest','Largest first']],f.order)}</select>
    </div><div id="results"></div></section>`;
}
