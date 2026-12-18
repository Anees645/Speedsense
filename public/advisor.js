import { $, state, action, icon, byId, catBadge, money, esc, request, empty, dateText, jump } from './ui.js';
import { field, pair, amount, dialog, method, input, undoLinked, confirmRemoval } from './forms.js';
import { options } from './transactions.js';
import { budgetPosition } from './allowance.js';

const priority = ['High','Medium','Low'];
const verdict = position => {
  if (!position) return '<span class="pill">Set budget first</span>';
  const color = position.available < 0 ? 'risk' : position.daily < state.data.dailyMinimum ? 'wait' : 'ok';
  return `<span class="pill ${color}">${position.status}</span>`;
};
export function advisorPage() {
  const d = state.data;
  const planned = d.wishlist.filter(w=>w.status==='planned')
    .sort((a,b)=>priority.indexOf(a.priority)-priority.indexOf(b.priority));
  const purchased = d.wishlist.filter(w=>w.status==='purchased');
  return `<div class="split purchase-layout">
    <section class="card section">
      <div class="spread"><h2>Can I afford it?</h2>${action('wish-min','Daily minimum','settings-2','text-link')}</div>
      <p class="sub">Check a purchase against this month’s budget after reserving unpaid bills.</p>
      <form id="price-check">
        ${field('Item name',input('productName',state.quote?.productName,'maxlength="60" placeholder="e.g. Wireless headphones"'))}
        ${field('Price (PKR)',amount('estimatedPrice',state.quote?.estimatedPrice))}
        <div class="spread check-footer"><span class="sub">Daily minimum · ${money(d.dailyMinimum)}</span>
          ${action('wish-add','Add to wishlist','heart','btn secondary slim')}</div>
      </form>
    </section>
    <section class="card section advisor-result" aria-live="polite" id="estimate"></section>
  </div>
  <section class="card section"><div class="spread"><h2>Wishlist</h2><span class="pill">${planned.length} planned</span></div>
    ${planned.length ? `<div class="item-list">${planned.map(item=>{
      const id = `data-id="${item._id}"`;
      const result = budgetPosition(d,item.estimatedPrice);
      const day = item.desiredPurchaseDate ? ' · Target ' + dateText(item.desiredPurchaseDate,{day:'numeric',month:'short',year:'numeric'}) : '';
      return `<article class="wish-row">
        <div class="row">${catBadge(byId(item.categoryId))}<div><b>${esc(item.productName)}</b>
          <small>${item.priority} priority${day}</small></div></div>
        <div class="wish-price"><b>${money(item.estimatedPrice)}</b>${result ? `<small>${money(result.daily)}/day left</small>` : ''}</div>
        <div>${verdict(result)}</div>
        <div class="row actions">${action('wish-check','Check','','text-link',id)}
        ${action('wish-edit','Edit','','text-link',id)}
        ${action('wish-buy','Record purchase','shopping-bag','btn secondary slim',id)}</div>
      </article>`;
    }).join('')}</div>` : empty('heart','No planned purchases','Enter an item and price above to start a wishlist.')}
    <p class="sub">Each result assumes you buy that item alone today. Your target date is a reminder.</p>
  </section>
  ${purchased.length ? `<details class="card section"><summary>Purchased items (${purchased.length})</summary>
    ${purchased.map(item=>`<div class="item-row"><div><b>${esc(item.productName)}</b><small>${dateText(item.purchasedOn,{day:'numeric',month:'short',year:'numeric'})}</small></div>
      <b>${money(item.estimatedPrice)}</b>${action('wish-undo','Undo purchase','undo-2','text-link',`data-id="${item._id}"`)}</div>`).join('')}</details>` : ''}`;
}
export function updateAdvisor() {
  const d=state.data, before=budgetPosition(d);
  const box=$('#estimate'), price=$('#price-check [name=estimatedPrice]');
  state.quote=Object.fromEntries(new FormData($('#price-check')));
  if (!before) {
    box.innerHTML=empty('wallet','Set this month’s budget','You can still save items to your wishlist.',jump('budgets','Open budgets'));
    return;
  }
  const invalid=price.value!=='' && !price.validity.valid;
  const hasPrice = price.value!=='' && !invalid;
  const result=budgetPosition(d,hasPrice ? Number(price.value) : 0);
  const margin=before.available - d.dailyMinimum * before.days;
  box.innerHTML=`<div class="spread"><h2>${hasPrice?'After purchase':'Current allowance'}</h2>${hasPrice?verdict(result):''}</div>
    <div class="budget-head"><strong class="number">${money(result.daily)}</strong><span>per day</span></div>
    <div class="math-row"><span>Budget less spending</span><b>${money(d.budget.totalBudget-d.stats.spent)}</b></div>
    <div class="math-row"><span>Unpaid bills</span><b>−${money(d.bills.reserved)}</b></div>
    ${hasPrice?`<div class="math-row"><span>Proposed purchase</span><b>−${money(Number(price.value))}</b></div>`:''}
    <div class="math-row total"><span>${result.available<0?'Shortfall':'Left for '+before.days+(before.days===1?' day':' days')}</span><b>${money(Math.abs(result.available))}</b></div>
    <p class="sub">${invalid?'Enter a positive price in whole rupees.':margin>=0?
      `The highest item price that leaves ${money(d.dailyMinimum)} per day, including today, is ${money(margin)}.` :
      `The current budget is already ${money(-margin)} below your daily minimum over the remaining days.`}</p>`;
}
function editItem(item) {
  const form = $('#price-check').elements;
  const productName = item?.productName ?? form.productName.value;
  const estimatedPrice = item?.estimatedPrice ?? form.estimatedPrice.value;
  const path = item?'wishlist/'+item._id:'wishlist';
  const categories=state.data.categories;
  const content=field('Item name',input('productName',productName,'required maxlength="60"'))+
    pair(field('Price (PKR)',amount('estimatedPrice',estimatedPrice)),
      field('Category',`<select name="categoryId">${options(categories.map(c=>[c._id,c.categoryName]),
        item?.categoryId || categories.find(c=>c.categoryName==='Shopping')?._id)}</select>`))+
    pair(field('Priority',`<select name="priority">${options(priority.map(p=>[p,p]),item?.priority || 'Medium')}</select>`),
      field('Target date (optional)',input('desiredPurchaseDate',item?.desiredPurchaseDate?.slice(0,10),
        'type="date" min="2000-01-01" max="2100-12-31"')));
  dialog(item?'Edit wishlist item':'Save to wishlist',content,'Save item',async v=>{
    await request(path,item?'PUT':'POST',{...v,estimatedPrice:+v.estimatedPrice});
    return 'Wishlist saved';
  },{remove:item && (()=>confirmRemoval(path,'Remove '+esc(item.productName)+' from your wishlist?'))});
}
export function wishAction(button) {
  const cmd=button.dataset.action, d=state.data;
  const item=d.wishlist.find(w=>w._id===button.dataset.id);
  if (cmd==='wish-min') return dialog('Daily minimum',
    field('Minimum to keep each day (PKR)',amount('dailyMinimum',d.dailyMinimum,'min="0" required'))+
    '<p class="sub">If a purchase brings the daily allowance below this amount, the advisor suggests waiting.</p>',
    'Save minimum',async v=>{
      await request('wishlist/minimum','PUT',{dailyMinimum:+v.dailyMinimum});
      return 'Daily minimum updated';
    });
  if (cmd==='wish-check') {
    const form=$('#price-check').elements;
    form.productName.value=item.productName;
    form.estimatedPrice.value=item.estimatedPrice;
    updateAdvisor();
    $('#price-check').closest('section').scrollIntoView({block:'start'});
    return;
  }
  if (cmd==='wish-add'||cmd==='wish-edit') return editItem(item);
  if (cmd==='wish-undo') return undoLinked(item.transactionId,item.productName,item.estimatedPrice,'purchase',
    'This removes the expense and returns the item to your wishlist.');
  if (cmd==='wish-buy') {
    const result=budgetPosition(d,item.estimatedPrice);
    dialog('Record a purchase',`<p><b>${esc(item.productName)} · ${money(item.estimatedPrice)}</b></p>
      <p>${result?verdict(result)+' · '+money(result.daily)+'/day left':'No budget set for this month.'}</p>
      ${method('Cash')}<p class="sub">Record today’s expense once. Edit the item first if you paid a different price.</p>`,
      'Record purchase',async v=>{
        await request('wishlist/'+item._id+'/purchase','POST',{...v,amount:item.estimatedPrice});
        state.quote=null;
        return 'Purchase recorded';
      });
  }
}
