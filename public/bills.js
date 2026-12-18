import { state, action, icon, catBadge, byId, money, dateText, esc, empty, request, isoMonth } from './ui.js';
import { amount, dialog, field, method, input, pair, confirmRemoval, undoLinked } from './forms.js';
import { options } from './transactions.js';

const when = value => dateText(value,{day:'numeric',month:'short',year:'numeric'});
const cycle = { monthly:'Monthly', quarterly:'Quarterly', yearly:'Yearly' };
function dueRow(item) {
  const info = `data-id="${item.billId}" data-date="${item.dueDate}"`;
  const late = item.dueDate < state.today;
  const today = item.dueDate === state.today;
  const label = late ? 'Overdue' : today ? 'Due today' : 'Upcoming';
  return `<article class="item-row">
    <div class="row">${catBadge(byId(item.categoryId))}<div><b>${esc(item.name)}</b>
      <small>${when(item.dueDate)} · <span class="${late?'red':today?'gold':''}">${label}</span></small></div></div>
    <b>${money(item.amount)}</b>
    <div class="row actions">${action('bill-skip','Skip','','text-link',info)}
      ${action('bill-pay','Mark paid','check','btn secondary slim',info)}</div>
  </article>`;
}
function schedule(bill) {
  const info = `data-id="${bill._id}"`;
  return `<div class="schedule">
    <div class="spread"><div class="row">${catBadge(byId(bill.categoryId))}<b>${esc(bill.billName)}</b></div>
      <b>${money(bill.amount)}</b></div>
    <small>${cycle[bill.frequency]}${bill.isSubscription?' subscription':''} · ${bill.isActive ? money(bill.annual) + ' per year' : 'Stopped'}</small>
    <div class="spread"><small>${bill.nextDueDate ? 'Due ' + when(bill.nextDueDate) : 'No further bills'}</small>
      <div class="row actions">${bill.isActive ? action('bill-edit','Edit','pencil','text-link',info) +
        action('bill-stop','Stop','','text-link',info) : ''}
        ${!bill.hasHistory ? action('bill-delete','Delete','','delete-btn',info) : ''}</div></div>
  </div>`;
}
function eventRow(e) {
  const paid = e.status === 'paid';
  return `<div class="item-row">
    <div class="row">${catBadge(byId(e.categoryId))}<div><b>${esc(e.name)}</b>
    <small>Due ${when(e.dueDate)} · ${paid?'Paid':'Skipped'} ${when(e.recordedOn)}</small></div></div>
    <b>${paid ? money(e.amount) : 'Skipped'}</b>
    ${action('bill-undo',paid?'Undo payment':'Restore date','undo-2','text-link',
      `data-id="${e.billId}" data-date="${e.dueDate}"`)}</div>`;
}
export function billsPage() {
  const b = state.data.bills;
  return `<section class="metrics feature-metrics">
    <article class="card metric scenario"><div class="metric-name">${icon('calendar-clock')}Unpaid through month end</div>
      <strong class="number">${money(b.reserved)}</strong><span>Includes outstanding earlier bills</span></article>
    <article class="card metric"><div class="metric-name">${icon('alarm-clock')}Due this month or earlier</div>
      <strong class="number">${b.open.length} open</strong><span class="sub">${b.overdue} overdue</span></article>
    <article class="card metric"><div class="metric-name">${icon('repeat')}Annual subscriptions</div>
      <strong class="number">${money(b.annualSubscriptions)}</strong><span class="sub">At current active rates</span></article>
  </section>
  <section class="card section"><div class="spread"><h2>Payment queue</h2>${action('bill-add','New bill','plus')}</div>
    ${b.open.length ? `<div class="item-list">${b.open.map(dueRow).join('')}</div>` :
      empty('calendar-check','Nothing outstanding','Upcoming bills will appear here when their month begins.')}
  </section>
  <section class="card section"><h2>Recurring schedules</h2>
    ${b.schedules.length ? `<div class="plans-grid">${b.schedules.map(schedule).join('')}</div>` :
      '<p class="muted">Add a monthly, quarterly or yearly bill to get started.</p>'}
  </section>
  ${b.history.length ? `<details class="card section"><summary>Payment history (${b.history.length})</summary>
    <div class="item-list history">${b.history.map(eventRow).join('')}</div></details>` : ''}`;
}
function billDialog(bill) {
  const optionsList = state.data.categories.map(c=>[c._id,c.categoryName]);
  const initial = bill?.categoryId || state.data.categories.find(c=>c.categoryName==='Bills')?._id;
  const locked = bill?.hasHistory;
  const content = field('Name', input('billName',bill?.billName,'required maxlength="60" placeholder="e.g. Internet bill"')) +
    pair(field('Amount (PKR)',amount('amount',bill?.amount)),
      field('Category',`<select name="categoryId">${options(optionsList,initial)}</select>`)) +
    pair(field('First due date',input('firstDueDate',bill?.firstDueDate.slice(0,10) || state.today,
      `required type="date" min="2000-01-01" max="2100-12-31" ${locked?'disabled':''}`)),
    field('Repeat',`<select name="frequency" ${locked?'disabled':''}>${options(Object.entries(cycle),bill?.frequency)}</select>`)) +
    `<label class="check-line"><input name="isSubscription" type="checkbox" ${bill?.isSubscription?'checked':''}>Include in annual subscription cost</label>
    <p class="sub">${locked?'Changes affect all unpaid dates. Stop this schedule and add a new one to change its frequency.':
      'An earlier start date creates unpaid entries from that date. Mark past payments or skip dates you don’t owe.'}</p>`;
  dialog(bill?'Edit schedule':'New recurring bill',content,'Save schedule',async v=>{
    await request(bill?'bills/'+bill._id:'bills',bill?'PUT':'POST',{...v,amount:+v.amount,isSubscription:v.isSubscription==='on',
      firstDueDate:v.firstDueDate || bill.firstDueDate.slice(0,10), frequency:v.frequency || bill.frequency});
    return 'Schedule saved';
  });
}
export function billAction(button) {
  const { action:cmd, id, date } = button.dataset;
  const { schedules, history, open } = state.data.bills;
  const bill = schedules.find(b=>b._id===id);
  if (cmd==='bill-add'||cmd==='bill-edit') return billDialog(bill);
  const url = 'bills/' + id;
  const name = esc(bill.billName);
  if (cmd==='bill-delete') return confirmRemoval(url,'Delete the schedule for '+name+' and all its pending dates?');
  if (cmd==='bill-stop') return dialog('Stop future bills?',`<p>${name} will stop after this month. Existing bills stay in your queue until paid or skipped.</p>`,
    'Stop schedule', async()=>{ await request(url+'/stop','POST'); return 'Schedule stopped'; });
  const matches = e=>e.billId===id && e.dueDate===date;
  if (cmd==='bill-undo') {
    const e=history.find(matches);
    if (e.status==='paid') return undoLinked(e.transactionId,e.name,e.amount,'bill payment',
      'The payment will be removed from expenses. This date will return to your queue at the current rate.');
    return dialog('Restore skipped date?',`<p>Put ${name} for ${when(date)} back into your unpaid bills.</p>`,
      'Restore',async()=>{await request(url+'/restore','POST',{dueDate:date}); return 'Bill restored';});
  }
  const pay=cmd==='bill-pay';
  const item=open.find(matches);
  const intro=`<p><b>${name} · ${money(item.amount)}</b></p><p>Due ${when(date)}</p>`;
  dialog(pay?'Record bill payment':'Skip this date?',intro+(pay?
    method('Bank transfer')+'<p class="sub">This records one expense dated today. No money is transferred.</p>':
    '<p class="sub">This date will be removed from the unpaid total. Later dates stay on schedule.</p>'),
    pay?'Record payment':'Skip date',async v=>{
      await request(url+'/record','POST',{...v,status:pay?'paid':'skipped',dueDate:date,amount:item.amount});
      state.month=isoMonth(state.today);
      return pay?'Payment recorded':'Date skipped';
    });
}
