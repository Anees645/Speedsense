import { $, state, esc, money, monthText, selectedDate, request, action, iconButton, icons, toast, isoMonth } from './ui.js';
import { options } from './transactions.js';

const field = (title, content, extra = '') => `<label class="field ${extra}">${title}${content}</label>`;
const input = (name, value = '', more = '') => `<input name="${name}" value="${esc(value)}" ${more}>`;
const amount = (name, value = '', more = 'required min="1"') =>
  input(name, value, `type="number" step="1" inputmode="numeric" max="1000000000" placeholder="0" ${more}`);
const dateInput = value => field('Date', input('transactionDate', value?.slice(0,10) || selectedDate(),
  `type="date" min="2000-01-01" max="${state.today}" required`));
const method = value => field('Payment method', `<select name="paymentMethod">${options(
  state.data.paymentMethods.map(m => [m,m]),value)}</select>`);
const pair = (a,b) => `<div class="form-pair">${a}${b}</div>`;

function dialog(title, content, submitText, handler, { danger = false, remove } = {}) {
  const el = $('#modal');
  el.innerHTML = `<form id="dialog-form"><div class="spread modal-head"><h2 id="dialog-title">${title}</h2>
    ${iconButton('close','Close','x')}</div><div class="modal-body">${content}</div>
    <p class="form-error" role="alert"></p><div class="modal-actions">
      ${remove ? action('remove', 'Delete','trash-2','delete-btn') : ''}
      ${action('close','Cancel','','btn secondary')}<button class="btn ${danger ? 'danger' : ''}" type="submit">${submitText}</button>
    </div></form>`;
  if (!el.open) el.showModal();
  icons();
  const form = $('#dialog-form');
  if (remove) form.querySelector('[data-action="remove"]').onclick = remove;
  const initial = form.querySelector('input:not([type=hidden]), select');
  if (initial) initial.focus();
  form.onsubmit = async event => {
    event.preventDefault();
    const button = form.querySelector('[type="submit"]');
    const result = Object.fromEntries(new FormData(form));
    button.disabled = true;
    form.querySelector('.form-error').textContent = '';
    try {
      const feedback = await handler(result);
      el.close();
      toast(feedback);
      window.dispatchEvent(new Event('data-changed'));
    } catch (err) {
      form.querySelector('.form-error').textContent = err.message;
    } finally { button.disabled = false; }
  };
}
function confirmRemoval(path, message) {
  dialog('Delete this record?', `<p>${message}</p>`, 'Delete', async () => {
    await request(path,'DELETE');
    return 'Record deleted';
  }, { danger:true });
}

export function transactionDialog(row, initial = 'expense') {
  if (row?.wishlistId) return undoLinked(row._id, row.description, row.amount, 'purchase',
    'The expense will be removed and the item will return to your wishlist.');
  if (row?.billId) return undoLinked(row._id, row.description, row.amount, 'bill payment',
    'The payment will be removed from your expenses and the bill will be due again.');
  if (row?.type === 'saving') {
    dialog('Savings contribution', `<p>${esc(row.description)} · <b>${money(row.amount)}</b></p>
      <p>Undoing this entry also reduces the saved amount for this goal. You can then record a corrected contribution.</p>`,
    'Undo contribution', async () => {
      await request('transactions/' + row._id,'DELETE');
      return 'Contribution reversed';
    }, { danger: true });
    return;
  }
  const type = row?.type || initial;
  const category = field('Category', `<select name="categoryId" required>${options(
    state.data.categories.map(c => [c._id,c.categoryName]),row?.categoryId)}</select>`, 'category-field');
  const fields = `<div class="segmented">
    ${['expense','income'].map(t => `<label><input type="radio" name="type" value="${t}" ${t === type ? 'checked' : ''}>
    <span>${t === 'expense' ? 'Expense' : 'Income'}</span></label>`).join('')}</div>
    ${field('Description',input('description', row?.description, 'required maxlength="90" placeholder="e.g. Lunch on campus"'))}
    ${pair(field('Amount (PKR)', amount('amount',row?.amount)),dateInput(row?.transactionDate))}
    ${pair(category, method(row?.paymentMethod))}
    <details ${row?.merchant || row?.tags.length ? 'open' : ''}><summary>Merchant & tags</summary>
      ${field('Merchant (optional)',input('merchant',row?.merchant,'maxlength="60" placeholder="e.g. Campus café"'))}
      ${field('Tags (comma separated)',input('tags',row?.tags.join(', '),'placeholder="lunch, campus" maxlength="154"'))}
    </details>`;
  const path = row ? 'transactions/' + row._id : 'transactions';
  dialog(row ? 'Edit transaction' : 'Add transaction', fields, row ? 'Save changes' : 'Add transaction', async v => {
    const result = await request(path, row ? 'PUT' : 'POST', {
      ...v, amount: Number(v.amount), tags: v.tags.split(',').map(t => t.trim()).filter(Boolean)
    });
    state.month = ['bills','advisor','challenges'].includes(state.page) ? isoMonth(state.today) : isoMonth(result.transactionDate);
    state.pageNumber = 1;
    state.filters = { search:'', type:'', category:'', order:'newest' };
    return row ? 'Transaction updated' : 'Transaction added';
  }, { remove: row && (() => confirmRemoval(path, `Delete “${esc(row.description)}” for ${money(row.amount)}? This will update your totals.`)) });
  const toggle = () => {
    const income = $('#dialog-form').elements.type.value === 'income';
    $('.category-field').hidden = income;
    $('.category-field select').disabled = income;
  };
  $('#dialog-form').onchange = toggle;
  toggle();
  $('[name=description]').focus();
}

export function budgetDialog() {
  const { budget, categories } = state.data;
  const fields = `<p class="muted">${monthText()}</p>
    ${field('Total budget (PKR)',amount('totalBudget',budget?.totalBudget))}
    <p class="sub">Optional category limits must fit inside your total. Leave a field blank for no category limit.</p>
    <div class="limit-grid">${categories.map(c => field(esc(c.categoryName),amount(c._id,
      budget?.categoryBudgets.find(i => i.categoryId === c._id)?.limit ?? '', 'min="1"'))).join('')}</div>
    <p class="sub" id="allocation"></p>`;
  dialog('Monthly budget', fields, 'Save budget', async v => {
    const categoryBudgets = categories.filter(c => v[c._id]).map(c => ({categoryId:c._id, limit:Number(v[c._id])}));
    await request('budgets/' + state.month, 'PUT', { totalBudget:Number(v.totalBudget), categoryBudgets });
    return 'Budget saved';
  });
  const update = () => {
    const form = $('#dialog-form');
    const left = Number(form.totalBudget.value) - categories.reduce((sum, c) => sum + Number(form.elements[c._id].value),0);
    $('#allocation').textContent = money(Math.abs(left)) + (left < 0 ? ' over the budget' : ' unallocated');
    $('#allocation').classList.toggle('red',left < 0);
  };
  $('#dialog-form').oninput = update;
  update();
}
export function categoryDialog() {
  dialog('New category', field('Category name',input('categoryName','','required maxlength="32" placeholder="e.g. Pets"')),
    'Create category',async data => {
      await request('categories','POST',data);
      return 'Category added';
    });
}
export function goalDialog(g) {
  const fields = field('Goal name', input('goalName', g?.goalName, 'required maxlength="50" placeholder="e.g. New laptop"')) +
    pair(field('Target (PKR)', amount('targetAmount',g?.targetAmount)),
      field('Monthly plan (PKR)', amount('monthlyContribution',g?.monthlyContribution,'min="0"'))) +
    field('Target date (optional)', input('deadline',g?.deadline?.slice(0,10),'type="date" min="2000-01-01" max="2100-12-31"')) +
    '<p class="sub">The monthly plan is used for estimates. Add contributions separately when you save money.</p>';
  const path = g ? 'goals/' + g._id : 'goals';
  dialog(g ? 'Edit goal' : 'New savings goal',fields,g ? 'Save changes' : 'Create goal', async v => {
    await request(path,g ? 'PUT' : 'POST',{...v,targetAmount:Number(v.targetAmount),monthlyContribution:Number(v.monthlyContribution)});
    return 'Goal saved';
  }, {remove:g && !g.currentAmount && (() => confirmRemoval(path,`Delete your empty goal “${esc(g.goalName)}”?`))});
}
export function contributionDialog(g) {
  const left = g.targetAmount - g.currentAmount;
  dialog('Add contribution', `<p><b>${esc(g.goalName)}</b> · ${money(left)} left</p>` +
    field('Amount (PKR)',amount('amount',Math.min(left, g.monthlyContribution) || '')) + pair(dateInput(state.today), method('Bank transfer')),
  'Add contribution', async v => {
    await request('goals/' + g._id + '/contributions', 'POST', { ...v,amount:Number(v.amount) });
    state.month = isoMonth(v.transactionDate);
    return 'Contribution recorded';
  });
}
export function sampleDialog() {
  dialog('Load sample data?', '<p>This adds five calendar months of fictional activity, monthly budgets and two savings goals to this account. For personal use, keep a separate account without sample data.</p>',
    'Load sample data',async () => {
      await request('sample','POST');
      state.month = isoMonth(state.today);
      return 'Sample data loaded';
    });
}

export function undoLinked(id, name, value, label, explanation) {
  dialog('Undo ' + label + '?', `<p><b>${esc(name)}</b> · ${money(value)}</p><p>${explanation}</p>`,
    'Undo ' + label, async () => {
      await request('transactions/' + id, 'DELETE');
      return 'Expense reversed';
    }, { danger: true });
}
export { field, input, amount, pair, method, dialog, confirmRemoval };
