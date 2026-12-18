import { state, $, byId, icon, action, bar, pct, progress, esc, jump, catBadge, dateText, empty, money } from './ui.js';
import { options } from './transactions.js';
import { comparison, allowancePanel } from './overview.js';
import { insightTabs, habitsPage } from './habits.js';
import { savedPlans } from './scenarios.js';

export function budgetsPage() {
  const { budget, categories, stats } = state.data;
  const spent = stats.spent;
  const remaining = budget ? budget.totalBudget - spent : 0;
  return `<section class="card section">
    <div class="spread"><h2>Monthly budget</h2>${action('budget',budget ? 'Edit budget' : 'Set budget','sliders-horizontal','btn secondary')}</div>
    ${budget ? `<div class="budget-head"><strong class="number">${money(spent)}</strong><span class="muted">of ${money(budget.totalBudget)}</span></div>
      ${bar(pct(spent,budget.totalBudget), remaining < 0 ? 'var(--red)' : 'var(--purple)')}
      <div class="spread budget-caption"><span>${pct(spent,budget.totalBudget)}% used</span>
      <b class="${remaining < 0 ? 'red' : 'green'}">${money(Math.abs(remaining))} ${remaining < 0 ? 'over budget' : 'left'}</b></div>` :
      '<p class="muted">Choose an overall spending limit and optional limits for individual categories.</p>'}
  </section>
  ${budget ? allowancePanel() : ''}
  <section class="card section"><div class="spread"><h2>Category limits</h2>
    ${action('category', 'New category', 'plus','text-link')}</div>
    <p class="sub">Mark categories as optional to track repeated purchases under Insights → Spending habits. This setting applies across months.</p>
    <div class="budget-grid">${categories.map(c => {
      const actual = stats.breakdown.find(row => row._id === c._id)?.total || 0;
      const limit = budget?.categoryBudgets.find(row => row.categoryId === c._id)?.limit;
      const over = limit && actual > limit;
      return `<div class="budget-item"><div class="spread"><div class="row">${catBadge(c)}<b>${esc(c.categoryName)}</b></div>
        ${limit ? `<span class="${over ? 'red' : 'muted'}">${pct(actual,limit)}%</span>` : '<span class="muted">No limit</span>'}</div>
        ${bar(pct(actual,limit),over ? 'var(--red)' : c.color)}
        <div class="spread sub"><span>${money(actual)} spent</span>
        ${limit ? `<span class="${over ? 'red' : ''}">${money(Math.abs(limit - actual))} ${over ? 'over' : 'left'}</span>` : ''}</div>
        <label class="check-line"><input type="checkbox" data-optional="${c._id}" ${c.isOptional?'checked':''}
          aria-label="Mark ${esc(c.categoryName)} optional">Optional spending</label></div>`;
    }).join('')}</div></section>`;
}

export function goalsPage() {
  const { goals } = state.data;
  return `<div class="spread"><p class="muted">All contributions count toward your goals, across every month.</p>
    ${action('goal','New goal','plus','btn secondary')}</div>
    ${goals.length ? `<div class="goals">${goals.map(g => {
      const remaining = g.targetAmount - g.currentAmount;
      const months = g.monthlyContribution ? Math.ceil(remaining / g.monthlyContribution) : 0;
      const deadline = g.deadline ? dateText(g.deadline, {day:'numeric',month:'short',year:'numeric'}) : null;
      return `<section class="card section goal">
        <div class="spread"><span class="badge-icon lavender">${icon(remaining ? 'target' : 'circle-check-big',22)}</span>
        ${action('goal','Edit','pencil','text-link',`data-id="${g._id}"`)}</div>
        <div class="goal-mini">${progress(g)}</div>
        <p>${remaining ? `<b>${money(remaining)}</b> to go${deadline ? ' · Due ' + deadline : ''}` : '<b class="green">Goal reached</b>'}</p>
        <p class="sub">${!remaining ? 'Your full target is now funded.' : months ?
          `About ${months} more ${months===1?'month':'months'} at ${money(g.monthlyContribution)} per month.` :
          'Edit your goal to set a monthly contribution.'}</p>
        ${remaining ? action('contribute','Add contribution','plus','btn secondary',`data-id="${g._id}"`) : ''}
      </section>`;
    }).join('')}</div>` : `<section class="card section">${empty('target','What are you saving for?',
      'Create a goal, then add each contribution as you make it.',action('goal','Create a goal','plus'))}</section>`}
    <div class="notice">${icon('info',18)}<span>Contributions move money into a goal. They do not increase your expenses. To reverse one, open it in Transactions.</span></div>`;
}

export function insightsPage() {
  const { stats: s, budget, current, transactions } = state.data;
  const smallTotal = s.small.reduce((sum, item) => sum + item.total, 0);
  const count = s.small.reduce((sum, item) => sum + item.count, 0);
  const difference = budget && s.forecast !== null ? budget.totalBudget - s.forecast : null;
  const topDay = ['','Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'][s.weekdays[0]?._id];
  if (!s.count) return `<section class="card section">${empty('chart-no-axes-combined','No spending to analyse',
    'Choose a month with expenses or record a purchase to begin.', action('transaction','Add transaction','plus'))}</section>`;
  if (state.habits) return insightTabs()+habitsPage();
  return insightTabs()+`<section class="metrics insights">
    <article class="card metric"><div class="metric-name">${icon('calendar-range')}${current ? 'Month-end estimate' : 'Final spending'}</div>
      <strong class="number">${current && s.forecast === null ? 'Collecting data' : money(current ? s.forecast : s.spent)}</strong>
      <span class="sub">${!current ? 'Actual spending for this month' : s.forecast === null ? 'Needs five days and five expenses.' :
      difference === null ? 'Based on average daily spend' : money(Math.abs(difference)) + (difference < 0 ? ' above budget' : ' within budget')}</span></article>
    <article class="card metric"><div class="metric-name">${icon('coins')}Small purchases</div>
      <strong class="number">${money(smallTotal)}</strong><span class="sub">${count} purchases of ${money(s.smallLimit)} or less</span></article>
    <article class="card metric"><div class="metric-name">${icon('calendar-days')}Top spending day</div>
      <strong class="number">${topDay}</strong><span class="sub">${money(s.weekdays[0].total)} across all ${topDay}s</span></article>
  </section>
  <div class="split detail-split">
    <section class="card section"><div class="spread"><h2>Category comparison</h2></div><div class="row compare">${comparison()}</div>
      <p class="sub">${current ? 'Through today, compared with the same part of last month.' : 'Compared with the previous calendar month.'}</p>
      <div class="comparison-list">${state.data.categories.map(c => {
        const thisMonth = s.breakdown.find(row => row._id === c._id)?.total || 0;
        const lastMonth = s.priorCategories.find(row => row._id === c._id)?.total || 0;
        if (!thisMonth && !lastMonth) return '';
        const diff = thisMonth - lastMonth;
        return `<div class="compare-row">${catBadge(c)}<div><b>${esc(c.categoryName)}</b><small>${money(lastMonth)} → ${money(thisMonth)}</small></div>
          <b class="${diff > 0 ? 'red' : diff < 0 ? 'green' : ''}">${diff > 0 ? '+' : ''}${money(diff)}</b></div>`;
      }).join('')}</div></section>
    <div class="stack"><section class="card section"><div class="spread"><h2>Unusual expenses</h2><span class="pill">${s.unusual.length}</span></div>
      <p class="sub">Compared with your purchases in each category over the previous three full months.</p>
      ${s.unusual.length ? s.unusual.map(u => {
        const row = transactions.find(t => t._id === u.id);
        return `<button class="anomaly" data-action="edit-tx" data-id="${u.id}"><div class="spread"><b>${esc(row.description)}</b><b>${money(row.amount)}</b></div>
          <small>${esc(byId(row.categoryId).categoryName)} average · ${money(u.mean)}</small></button>`;
      }).join('') : '<p>No flags. Each category needs at least five past purchases for comparison.</p>'}
      </section>
      <section class="card section spotlight"><div class="row title-icon">${icon('wand-sparkles')}<h2>Try a spending cut</h2></div>
        <p>See how a change in one category could affect a savings goal.</p>${jump('simulator','Open simulator')}</section>
    </div>
  </div>
  <details class="card section"><summary>How do these calculations work?</summary>
    <p>Month-end estimate = spending so far ÷ days elapsed × days in the month. It assumes the same pace continues. One-off purchases can distort it.</p>
    <p>We flag an expense only when it exceeds both twice the historical category average and the average plus two population standard deviations. At least five earlier purchases in that category are required.</p>
    <p>The top spending day groups purchases by weekday and adds their amounts. Savings contributions and income are excluded from these figures.</p></details>`;
}
export function simulatorPage() {
  const { stats, goals, current } = state.data;
  if (!stats.spent) return `<section class="card section">${empty('sliders-horizontal','Choose a month with spending',
    'The simulator uses your recorded expenses as its starting point.',action('transaction','Add transaction','plus'))}</section>${savedPlans()}`;
  const active = goals.filter(g => g.currentAmount < g.targetAmount);
  return `<div class="split detail-split simulator">
    <section class="card section"><h2>Adjust your spending</h2>
      <p class="muted">Use ${current ? 'spending so far this month' : 'this month’s recorded spending'} as a baseline. Move any slider to see the effect.</p>
      <div id="sliders">${stats.breakdown.map((c, i) => `<div class="slider-row">
        <label for="cut-${i}" class="spread"><span class="row">${catBadge(byId(c._id))}<b>${esc(c.name)}</b></span>
        <output id="cut-label-${i}"></output></label>
        <input type="range" id="cut-${i}" data-index="${i}" min="0" max="100" value="${i===0?20:0}" step="5">
        <div class="spread sub"><span>${money(c.total)}</span><span id="after-${i}"></span></div>
      </div>`).join('')}</div>
      ${action('reset-sim','Reset sliders','rotate-ccw','btn secondary')}</section>
    <div class="stack sticky"><section class="card section scenario">
      <div class="metric-name">${icon('sparkles')}Potential savings</div><strong class="number" id="saved-value" aria-live="polite"></strong>
      <div class="spread"><span>Recorded spending</span><b>${money(stats.spent)}</b></div>
      <div class="spread"><span>After changes</span><b id="after-value"></b></div></section>
      <section class="card section"><h2>Impact on a goal</h2>${active.length ?
        `<label class="field">Savings goal<select id="sim-goal">${options(active.map(g => [g._id,g.goalName]))}</select></label><div id="impact"></div>` :
        '<p class="muted">Create an active goal to estimate the time you could save.</p>' + jump('goals','View goals')}</section>
      <div class="row scenario-buttons">${action('plan-save','Save scenario','bookmark-plus')}
        ${action('plan-compare','Compare saved ('+state.data.scenarios.length+')','columns-2','btn secondary')}</div>
      <div class="notice">${icon('info')}<span>Saving a scenario keeps a copy of the calculation. It does not change your transactions, budgets or goals.</span></div>
    </div></div>${savedPlans()}`;
}
export function simulate() {
  if (!$('#sliders')) return;
  let savings = 0;
  state.data.stats.breakdown.forEach((c,i) => {
    const cut = Number($('#cut-' + i).value);
    const amount = Math.round(c.total * cut / 100);
    savings += amount;
    $('#cut-label-' + i).textContent = cut + '% less';
    $('#after-' + i).textContent = money(c.total - amount) + ' after';
  });
  $('#saved-value').textContent = money(savings);
  $('#after-value').textContent = money(state.data.stats.spent - savings);
  if (!$('#sim-goal')) return;
  const g = state.data.goals.find(goal => goal._id === $('#sim-goal').value);
  const left = g.targetAmount - g.currentAmount;
  const before = g.monthlyContribution ? Math.ceil(left / g.monthlyContribution) : null;
  const after = g.monthlyContribution + savings ? Math.ceil(left / (g.monthlyContribution + savings)) : null;
  const label = n => n ? n + (n === 1 ? ' month' : ' months') : 'No contribution';
  $('#impact').innerHTML = `<div class="spread"><span>At ${money(g.monthlyContribution)}/mo</span><b>${label(before)}</b></div>
    <div class="spread"><span>With savings</span><b class="green">${label(after)}</b></div>
    <p class="sub">Assumes you repeat this cut every month and add it to your regular contribution. ${state.data.current ? 'The baseline is a partial month.' : ''}</p>`;
}
