import { $, state, brand, action, icon, iconButton, icons, request, isoMonth, shiftMonth, monthText, toast, esc } from './ui.js';
import { overviewPage } from './overview.js';
import { transactionsPage, updateResults } from './transactions.js';
import { budgetsPage, goalsPage, insightsPage, simulatorPage, simulate } from './planning.js';
import { removeCharts, drawCharts } from './charts.js';
import { billsPage, billAction } from './bills.js';
import { advisorPage, updateAdvisor, wishAction } from './advisor.js';
import { explainChange } from './habits.js';
import { planAction, comparePlans, applyCuts } from './scenarios.js';
import { challengesPage, challengeAction } from './challenges.js';
import { transactionDialog, contributionDialog, categoryDialog, goalDialog, budgetDialog, sampleDialog } from './forms.js';

const pages = {
  overview: ['Overview','layout-dashboard',overviewPage],
  transactions: ['Transactions','arrow-left-right',transactionsPage],
  insights: ['Insights','chart-no-axes-combined',insightsPage],
  budgets: ['Budgets','wallet',budgetsPage],
  bills: ['Bills & subscriptions','calendar-clock',billsPage],
  advisor: ['Purchase advisor','shopping-bag',advisorPage],
  goals: ['Savings goals','target',goalsPage],
  simulator: ['What-if simulator','sliders-horizontal',simulatorPage],
  challenges: ['Challenges','trophy',challengesPage]
};
const subtitles = {
  transactions: 'Search and edit the entries for your selected month.',
  insights: 'Patterns and estimates from your expense history.',
  budgets: 'Track spending against your monthly limits.',
  bills: 'See what’s due, record payments and track recurring costs.',
  advisor: 'Check a price or revisit something on your wishlist.',
  goals: 'Put money aside for the things you care about.',
  simulator: 'See how a few changes could bring a goal closer.',
  challenges: 'Build habits and earn badges from your recorded activity.'
};
function clearFilters() {
  state.filters = { search:'', type:'', category:'', order:'newest' };
  state.pageNumber = 1;
}
function themePicker() {
  const current = document.documentElement.dataset.theme;
  const choice = (value, label, symbol) => `<button type="button" data-set-theme="${value}"
    aria-pressed="${current === value}" aria-label="${label} theme" title="${label} theme">
    ${icon(symbol, 16)}<span>${label}</span></button>`;
  return `<div class="theme-picker" role="group" aria-label="Color theme">
    ${choice('light','Light','sun')}${choice('dark','Dark','moon')}</div>`;
}
function authPage(register = false) {
  removeCharts();
  document.title = 'SpendSense · ' + (register ? 'Create account' : 'Sign in');
  $('#app').innerHTML = `<div class="auth">
    <section class="auth-aside">${brand}
      <div class="auth-copy"><div class="eyebrow">Personal finance</div>
        <h1>Make every<br>rupee count.</h1>
        <p>See where your money goes and try small changes before you commit to them.</p></div>
      <div class="auth-preview">
        <div class="spread"><div class="row">${icon('sparkles',19)} What-if simulator</div><span>Example</span></div>
        <div class="spread"><b>Dining out</b><b>20% less</b></div>
        <div class="fake-slider"><i></i></div>
        <div class="spread"><span>Rs 8,000 → Rs 6,400</span><b>Save Rs 1,600</b></div>
      </div>
    </section>
    <section class="auth-main"><form id="auth-form">
      <div class="auth-options"><div class="mobile-brand">${brand}</div>${themePicker()}</div>
      <h1>${register ? 'Create your account' : 'Welcome back'}</h1>
      <p class="muted">${register ? 'Start tracking your spending in Pakistani rupees.' : 'Sign in to your SpendSense account.'}</p>
      ${state.demo ? '<div class="notice">Temporary demo. Data resets when you stop the server.</div>' : ''}
      ${register ? '<label class="field">Full name<input name="fullName" autocomplete="name" required maxlength="60" placeholder="Your name"></label>' : ''}
      <label class="field">Email<input type="email" name="email" autocomplete="email" required maxlength="160" placeholder="you@example.com"></label>
      <label class="field">Password<input name="password" type="password" autocomplete="${register ? 'new-password' : 'current-password'}" minlength="8" required placeholder="At least 8 characters"></label>
      <p class="form-error" role="alert"></p>
      <button type="submit" class="btn">${register ? 'Create account' : 'Sign in'} ${icon('arrow-right',17)}</button>
      ${state.demo ? action('demo','Open sample dashboard','chart-pie','btn secondary') : ''}
      <p class="auth-switch">${register ? 'Already have an account?' : 'New to SpendSense?'}
        ${action(register ? 'sign-in' : 'register', register ? 'Sign in' : 'Create an account','','text-link')}</p>
    </form></section>
  </div>`;
  icons();
  $('#auth-form').onsubmit = async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    const submit = form.querySelector('button[type=submit]');
    submit.disabled = true;
    try { await begin(await request(register ? 'register' : 'login','POST',values)); }
    catch (err) { form.querySelector('.form-error').textContent = err.message; }
    finally { submit.disabled = false; }
  };
}
function sidebar() {
  const initials = state.user.fullName.split(/\s+/).slice(0,2).map(w=>w.charAt(0)).join('').toUpperCase();
  return `<aside id="sidebar">
    <div class="spread">${brand}${iconButton('menu','Close menu','x')}</div>
    <nav>${Object.entries(pages).map(([key,[name,symbol]],i)=>
      `${i===0 ? '<p>Workspace</p>' : i===3 ? '<p>Planning</p>' : ''}
      <a href="#${key}" ${state.page===key ? 'aria-current="page"' : ''}>${icon(symbol,19)}${name}</a>`).join('')}</nav>
    <div class="side-bottom">
      ${themePicker()}
      ${state.demo ? `<div class="demo-note"><div class="row">${icon('database',15)}<b>Demo mode</b></div>
        <p>Data resets when the server stops.</p></div>` : ''}
      <div class="profile"><span class="avatar">${esc(initials)}</span>
        <div><b class="truncate">${esc(state.user.fullName)}</b><small>Personal · PKR</small></div>
        ${iconButton('logout','Sign out','log-out')}</div>
    </div></aside>`;
}
function header() {
  const title = pages[state.page][0];
  const intro = state.page === 'overview' ?
    `Welcome back, ${esc(state.user.fullName.split(/\s/)[0])}. Here’s your monthly summary.` : subtitles[state.page];
  const showMonth = !['goals','bills','advisor','challenges'].includes(state.page);
  return `<header><div><h1>${title}</h1><p>${intro}</p></div>
    <div class="toolbar">${showMonth ? `<div class="month-picker">
      ${iconButton('previous','Previous month','chevron-left',state.month <= '2000-01' ? 'disabled' : '')}
      <label>${icon('calendar-days',16)}${monthText(state.month,true)}
        <input id="month" aria-label="Select month" type="month" min="2000-01" max="${isoMonth(state.today)}" value="${state.month}"></label>
      ${iconButton('next','Next month','chevron-right',state.month >= isoMonth(state.today) ? 'disabled' : '')}
    </div>` : ''}
    ${action('transaction','<span>Add transaction</span>','plus','btn add','aria-label="Add transaction"')}
    </div></header>`;
}
function render() {
  if (!state.user || !state.data) return;
  removeCharts();
  document.title = pages[state.page][0] + ' · SpendSense';
  $('#app').innerHTML = `<div class="layout">${sidebar()}<button class="overlay" data-action="menu" aria-label="Close navigation"></button>
    <main><div class="mobile-top">${iconButton('menu','Open menu','menu')}${brand}${themePicker()}</div>
    ${header()}<div class="content">${pages[state.page][2]()}</div></main></div>`;
  if (state.page === 'transactions') updateResults();
  if (state.page === 'insights' && state.habits) explainChange();
  if (state.page === 'simulator') {
    if (state.restoreCuts) applyCuts(state.restoreCuts,state.restoreGoal);
    else simulate();
    comparePlans();
  }
  state.restoreCuts=null;
  state.restoreGoal=null;
  if (state.page === 'advisor') {
    $('#price-check').onsubmit = e=>e.preventDefault();
    updateAdvisor();
  }
  icons();
  if (state.page === 'overview') drawCharts();
}
let serial = 0;
async function refresh() {
  const order = ++serial;
  try {
    const data = await request('overview?month=' + encodeURIComponent(state.month));
    if (order !== serial || !state.user) return;
    if (state.today && isoMonth(data.today)!==isoMonth(state.today) &&
        state.month===isoMonth(state.today)) {
      state.today=data.today;
      state.month=isoMonth(data.today);
      return refresh();
    }
    state.data = data;
    state.today = data.today;
    render();
  } catch (err) {
    if (!state.user || order !== serial) return;
    if (state.data) state.month = state.data.month;
    $('#app').innerHTML = `<div class="loading"><p>${esc(err.message)}</p>${action('retry','Try again')}</div>`;
    console.error(err);
  }
}
function getPage() {
  const key = location.hash.slice(1);
  return Object.hasOwn(pages,key) ? key : 'overview';
}
async function begin(session) {
  Object.assign(state,session);
  state.page = getPage();
  state.month = isoMonth(state.today);
  clearFilters();
  if (!state.user) return authPage();
  $('#app').innerHTML = '<div class="loading">Loading your dashboard…</div>';
  await refresh();
}
function end() {
  serial++;
  $('#modal').close();
  state.user = null;
  state.quote = null;
  state.habits = false;
  state.data = null;
  history.replaceState(null,'',location.pathname);
  authPage();
}
function changeMonth(key) {
  if (key < '2000-01' || key > isoMonth(state.today) || !/^\d{4}-\d{2}$/.test(key)) return;
  state.month = key;
  state.pageNumber = 1;
  refresh();
}
window.addEventListener('hashchange',() => {
  if (!state.user) return;
  state.page = getPage();
  if (state.page !== 'transactions') clearFilters();
  if (state.page !== 'advisor') state.quote=null;
  if (['bills','advisor','challenges'].includes(state.page) && state.month !== isoMonth(state.today)) {
    state.month = isoMonth(state.today);
    window.scrollTo(0,0);
    refresh();
    return;
  }
  render();
  window.scrollTo(0,0);
});
window.addEventListener('data-changed',refresh);
// A tab may stay open through midnight. The server is the source of calendar dates.
const localDay = () => new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Karachi'}).format(new Date());
let lastDaySeen = localDay();
function checkDay() {
  if (document.hidden || $('#modal').open) return;
  const date=localDay();
  if (date===lastDaySeen) return;
  lastDaySeen=date;
  if (state.user && state.data && state.today!==date) refresh();
}
document.addEventListener('visibilitychange',checkDay);
window.setInterval(checkDay,60000);
window.addEventListener('session-ended',end);
document.addEventListener('keydown',e => {
  if (e.key==='Escape') $('.layout')?.classList.remove('menu-open');
});
document.addEventListener('click',async event => {
  if (event.target.closest('nav a')) $('.layout').classList.remove('menu-open');
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const id = button.dataset.id;
  const goal = () => state.data.goals.find(g => g._id === id);
  try {
    if (button.dataset.action.startsWith('bill-')) return billAction(button);
    if (button.dataset.action.startsWith('wish-')) return wishAction(button);
    if (button.dataset.action.startsWith('plan-')) return planAction(button);
    if (button.dataset.action.startsWith('challenge-')) return challengeAction(button);
    switch (button.dataset.action) {
      case 'summary-tab': state.habits=false; return render();
      case 'habits-tab': state.habits=true; return render();
      case 'retry': return state.user ? refresh() : boot();
      case 'sign-in': return authPage();
      case 'register': return authPage(true);
      case 'demo': return await begin(await request('demo','POST'));
      case 'logout': await request('logout','POST'); return end();
      case 'close': return $('#modal').close();
      case 'menu': return $('.layout').classList.toggle('menu-open');
      case 'previous': return changeMonth(shiftMonth(-1));
      case 'next': return changeMonth(shiftMonth(1));
      case 'transaction': return transactionDialog();
      case 'income': return transactionDialog(null,'income');
      case 'edit-tx': return transactionDialog(state.data.transactions.find(t=>t._id===id));
      case 'budget': return budgetDialog();
      case 'category': return categoryDialog();
      case 'goal': return goalDialog(goal());
      case 'contribute': return contributionDialog(goal());
      case 'sample': return sampleDialog();
      case 'filter-category': clearFilters(); state.filters.category=id; location.hash='transactions'; return;
      case 'clear-filters': clearFilters(); return render();
      case 'prev-page': state.pageNumber--; return updateResults();
      case 'next-page': state.pageNumber++; return updateResults();
      case 'reset-sim':
        document.querySelectorAll('#sliders input').forEach(el=>el.value=0);
        return simulate();
    }
  } catch (err) { toast(err.message); }
});
document.addEventListener('input',e => {
  if (e.target.matches('#price-check input')) updateAdvisor();
  if (e.target.id === 'search') {
    state.filters.search = e.target.value;
    state.pageNumber=1;
    updateResults();
  }
  if (e.target.matches('#sliders input')) simulate();
});
document.addEventListener('change',async e => {
  const { id, value } = e.target;
  if (id==='plan-a'||id==='plan-b') return comparePlans(id);
  if (id==='driver-category') return explainChange();
  if (e.target.dataset.optional) {
    const box=e.target;
    box.disabled=true;
    try {
      await request('categories/'+box.dataset.optional+'/optional','PUT',{isOptional:box.checked});
      await refresh();
      toast('Spending preference updated');
    } catch (err) { box.checked=!box.checked; toast(err.message); }
    finally { box.disabled=false; }
    return;
  }
  if (id === 'month') changeMonth(value);
  if (id === 'trend-view') { state.chart = value; drawCharts(); }
  if (id === 'sim-goal') simulate();
  const filter = {'type-filter':'type','category-filter':'category','sort-filter':'order'}[id];
  if (filter) {
    state.filters[filter]=value;
    state.pageNumber=1;
    updateResults();
  }
});
async function boot() {
  try {
    const session = await request('session');
    if (session.demo && !session.user) return await begin(await request('demo','POST'));
    await begin(session);
  } catch {
    $('#app').innerHTML = `<div class="loading">Could not connect. Check the server.${action('retry','Try again')}</div>`;
  }
}
boot();
