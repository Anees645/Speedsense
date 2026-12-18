import { state, action, esc, icon, byId, money, pct, bar, jump, empty, progress, monthText, shiftMonth } from './ui.js';
import { transactionRows } from './transactions.js';
import { budgetPosition } from './allowance.js';

export function allowancePanel() {
  const d=state.data;
  if (!d.current) return '';
  const p=budgetPosition(d);
  const reserve=d.bills.reserved;
  const late=d.bills.overdue;
  if (!p) return `<div class="notice">${icon('calendar-days')}<span>Set this month’s budget to see your daily allowance.
    ${reserve ? money(reserve)+' is due in unpaid bills.' : ''} ${jump('budgets','Open budgets')}</span></div>`;
  return `<section class="card allowance">
    <div class="row"><span class="badge-icon lavender">${icon('calendar-days',20)}</span><div>
      <small>Daily allowance</small><b class="${p.daily < d.dailyMinimum ? 'gold' : ''}">${money(p.daily)}</b></div></div>
    <div class="allowance-detail"><b>${p.available<0 ? money(-p.available)+' short after bills' :
      money(p.available)+' for '+p.days+' '+(p.days===1?'day':'days')+', including today'}</b>
      <small>${money(reserve)} reserved for <a href="#bills">unpaid bills</a>${late?' · '+late+' overdue':''}</small></div>
    ${jump('advisor','Check a purchase')}
  </section>`;
}

export function comparison() {
  const { stats: s, current } = state.data;
  if (!s.prior) return '<span class="sub">No earlier spending to compare</span>';
  const change = pct(s.spent - s.prior, s.prior);
  return `<span class="change ${change > 0 ? 'red' : 'green'}">${icon(change > 0 ? 'trending-up' : change < 0 ? 'trending-down' : 'minus', 14)}
    ${Math.abs(change)}%</span><span class="sub">vs ${current ? 'same period' : 'last month'}</span>`;
}

function budgetMetric() {
  const { budget, stats } = state.data;
  const remaining = budget ? budget.totalBudget - stats.spent : 0;
  const used = budget ? pct(stats.spent, budget.totalBudget) : 0;
  return `<article class="card metric hero">
    <svg class="contours" viewBox="0 0 380 180" preserveAspectRatio="none" aria-hidden="true">
      ${Array.from({length:20}, (_, i) =>
        `<path d="M ${90+i*7} 200 C ${280+i*5} ${156-i*2} ${170+i*5} ${-40+i*5} 410 ${6+i*6}"/>`).join('')}
    </svg>
    <div class="spread"><div class="metric-name">${icon('wallet',19)}${remaining < 0 ? 'Over budget' : 'Budget remaining'}</div>
      <a class="light-link" href="#budgets" aria-label="Open budgets">${icon('arrow-up-right',17)}</a></div>
    <strong class="number">${budget ? money(Math.abs(remaining)) : 'No limit set'}</strong>
    ${budget ? `${bar(used, '#fff')}<div class="spread"><span>${used}% used</span><span>of ${money(budget.totalBudget)}</span></div>` :
      '<a class="light-link" href="#budgets">Set a monthly budget ↗</a>'}
  </article>`;
}

function metrics() {
  const s = state.data.stats;
  return `<section class="metrics">
    ${budgetMetric()}
    <article class="card metric">
      <div class="spread"><div class="metric-name"><span class="tiny-tile coral">${icon('arrow-up-right',18)}</span>Total spent</div>
        <a class="hint-link" href="#transactions" aria-label="View transactions">${icon('arrow-up-right',17)}</a></div>
      <strong class="number">${money(s.spent)}</strong>
      <div class="row">${comparison()}</div>
    </article>
    <article class="card metric">
      <div class="spread"><div class="metric-name"><span class="tiny-tile mint">${icon('arrow-down-left',18)}</span>Total income</div>
        ${action('income','','plus','icon-btn','title="Add income" aria-label="Add income"')}</div>
      <strong class="number">${money(s.income)}</strong>
      <div class="row sub"><b class="${s.income >= s.spent ? 'green' : 'red'}">${money(s.income - s.spent)}</b> after expenses</div>
    </article></section>`;
}
export function categoryPanel() {
  const s = state.data.stats;
  return `<section class="card section category-panel">
    <div class="spread"><h2>Spending by category</h2>${jump('insights', 'Details')}</div>
    ${s.spent ? `<div class="category-viz">
      <div class="donut"><canvas id="donut" aria-label="Expense shares by category" role="img"></canvas>
        <div class="donut-label"><span>Expenses</span><b>${s.count}</b></div></div>
      <div class="legend">${s.breakdown.map(c => `<button data-action="filter-category" data-id="${c._id}" title="${esc(c.name)} · ${money(c.total)}">
        <span class="dot" style="background:${byId(c._id).color}"></span>
        <span class="truncate">${esc(c.name)}</span><b>${pct(c.total, s.spent)}%</b></button>`).join('')}</div></div>` :
      empty('chart-pie','No expenses yet','Your category shares will appear here.')}
  </section>`;
}
function trend() {
  const hasHistory = state.data.stats.spent || state.data.stats.lastDaily.some(Boolean);
  return `<section class="card section chart-panel">
    <div class="spread"><h2>Spending trend</h2>
      <select aria-label="Chart type" id="trend-view" class="compact">
        <option value="daily">Daily</option><option value="cumulative" ${state.chart === 'cumulative' ? 'selected' : ''}>Cumulative</option>
      </select></div>
    <div class="chart-legend"><span><i></i>${monthText(state.month,true)}</span>
      <span><i class="dashed"></i>${monthText(shiftMonth(-1),true)}</span><small>PKR</small></div>
    ${hasHistory ? '<div class="line-chart"><canvas id="trend" role="img" aria-label="Current and previous month expenses in rupees"></canvas></div>' :
      empty('chart-no-axes-combined','Your first month starts here','Add an expense to start tracking your spending.')}
  </section>`;
}
function snapshot() {
  const { stats: s, goals } = state.data;
  const count = s.small.reduce((sum, item) => sum + item.count, 0);
  const total = s.small.reduce((sum, item) => sum + item.total, 0);
  const goal = goals.find(g => g.currentAmount < g.targetAmount) || goals[0];
  return `<div class="stack">
    <section class="card section spotlight">
      <div class="row title-icon">${icon('sparkles',19)}<h2>Spending insight</h2></div>
      <p>${count ? `Your <b>${count} small ${count === 1 ? 'purchase' : 'purchases'}</b> of ${money(s.smallLimit)} or less added up to <b>${money(total)}</b> this month.` :
        s.spent ? `Your largest category is <b>${esc(s.breakdown[0].name)}</b> at ${money(s.breakdown[0].total)}.` :
        'Record expenses to see how small purchases add up.'}</p>
      ${jump('insights','Explore insights')}
    </section>
    <section class="card section"><div class="spread"><h2>Savings goals</h2>${jump('goals', 'View all')}</div>
      ${goal ? `<div class="goal-mini">${progress(goal)}</div>` :
        '<p class="muted">Set a target and record what you put aside.</p>' + action('goal','Set a goal','plus','btn secondary')}</section>
    </div>`;
}
export function overviewPage() {
  const d = state.data;
  return `${d.canLoadSample ? `<div class="welcome-box"><div><b>Want to explore a few months of spending?</b>
    <p>Add fictional records to this empty account, or start with your own entries.</p></div>
    ${action('sample','Load sample data','database','btn secondary')}</div>` : ''}
    ${metrics()}
    ${allowancePanel()}
    <div class="split">${trend()}${categoryPanel()}</div>
    <div class="split lower"><section class="card section recent">
      <div class="spread"><h2>Recent transactions</h2>${jump('transactions','View all')}</div>
      ${transactionRows(d.transactions.slice(0, 5), true)}</section>${snapshot()}</div>`;
}
