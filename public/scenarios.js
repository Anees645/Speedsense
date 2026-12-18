import { $, state, action, esc, money, byId, dateText, request, empty, toast, monthText } from './ui.js';
import { field, input, dialog, confirmRemoval } from './forms.js';
import { options } from './transactions.js';

export function savedPlans() {
  const items=state.data.scenarios;
  const selector=(id,selected)=>`<select id="plan-${id}" aria-label="Scenario ${id.toUpperCase()}">${options(
    items.map(p=>[p._id,p.scenarioName]),selected._id)}</select>`;
  return `<section class="card section" id="saved-plans">
    <div class="spread"><h2>Saved scenarios</h2><span class="pill">${monthText(state.month,true)}</span></div>
    ${items.length ? `<p class="sub">Compare the original figures from each save. You can reuse a plan’s percentages on your current totals.</p>
    <div class="plan-select">${selector('a',items[0])}${items.length>1 ? selector('b',items[1]) : ''}</div>
    <div id="plan-table"></div>` :
    empty('bookmark','No saved scenarios for this month','Choose your reductions and save a named scenario to compare it here.')}
  </section>`;
}
function duration(n) {
  return n ? n+' mo' : 'No plan';
}
export function comparePlans(changed) {
  const items=state.data.scenarios, a=$('#plan-a'), b=$('#plan-b');
  if (!a) return;
  if (b && a.value===b.value) {
    const other=changed==='plan-a'?b:a;
    other.value=items.find(p=>p._id!==a.value)._id;
  }
  const plans=[a,b].filter(Boolean).map(sel=>items.find(p=>p._id===sel.value));
  const fields=(label,fn)=>`<tr><th scope="row">${label}</th>${plans.map(p=>`<td>${fn(p)}</td>`).join('')}</tr>`;
  const categories=Array.from(new Set(plans.flatMap(plan=>plan.categoryAdjustments.map(row=>row.categoryId))));
  const end=state.data.days;
  const partial=plans.some(p=>+p.through.slice(8,10)<end);
  const mismatch=plans.length>1 && (plans[0].originalExpenses!==plans[1].originalExpenses ||
    plans[0].through!==plans[1].through || categories.some(id=>plans[0].categoryAdjustments.find(c=>c.categoryId===id)?.original!==
      plans[1].categoryAdjustments.find(c=>c.categoryId===id)?.original));
  $('#plan-table').innerHTML=`${mismatch?'<p class="notice">These scenarios use different spending baselines. Compare the original totals first.</p>':''}
    <div class="table-scroll"><table class="plan-grid">
      <thead><tr><th>Measure</th>${plans.map(p=>`<th>${esc(p.scenarioName)}</th>`).join('')}</tr></thead>
      <tbody>
        ${fields('Through',p=>dateText(p.through))}
        ${fields('Original spending',p=>money(p.originalExpenses))}
        ${fields('After changes',p=>money(p.projectedExpenses))}
        ${fields('Potential savings',p=>`<b class="green">${money(p.projectedSavings)}</b>`)}
        ${fields(partial?'If repeated 12 times':'Annual savings estimate',p=>money(p.projectedSavings*12))}
        ${fields('Savings goal',p=>esc(p.goalName || '—'))}
        ${fields('Time to goal',p=>p.linkedGoalId?duration(p.monthsBefore)+' → '+duration(p.monthsAfter):'—')}
        ${categories.map(id=>fields(esc(byId(id)?.categoryName || 'Category'),p=>{
          const c=p.categoryAdjustments.find(item=>item.categoryId===id);
          return c?money(c.projected)+` <small>${c.percent}% less</small>`:'—';
        })).join('')}
        ${fields('Actions',p=>`<div class="plan-ops">
          ${state.data.stats.spent ? action('plan-load','Use cuts','rotate-ccw','text-link',`data-id="${p._id}"`):''}
          ${action('plan-remove','Delete','trash-2','delete-btn',`data-id="${p._id}"`)}</div>`)}
      </tbody></table></div>
      <p class="sub">Category rows show spending after each cut. ${partial?'A baseline covers only part of a month. The 12-repeat figure assumes the same saving every month.':'Annual estimates assume the same saving every month.'}</p>
      ${!b?'<p class="sub">Save another scenario this month to compare them side by side.</p>':''}`;
}
export function planAction(button) {
  const actionId=button.dataset.action;
  if (actionId==='plan-compare') return $('#saved-plans').scrollIntoView({block:'start'});
  if (actionId==='plan-save') {
    const cuts=state.data.stats.breakdown.map((c,i)=>({
      categoryId:c._id, original:c.total, percent:Number($('#cut-'+i).value)
    }));
    const goalId=$('#sim-goal')?.value;
    const note=`<p class="sub">Save this ${monthText()} comparison with ${esc($('#saved-value').textContent)} in potential savings.</p>`;
    return dialog('Save scenario',field('Scenario name',input('scenarioName','','maxlength="50" required placeholder="e.g. Fewer takeaways"'))+note,
      'Save scenario',async ({scenarioName})=>{
        await request('scenarios','POST',{month:state.month,scenarioName,goalId,cuts});
        state.restoreCuts=cuts;
        state.restoreGoal=goalId;
        return 'Scenario saved';
      });
  }
  const plan=state.data.scenarios.find(p=>p._id===button.dataset.id);
  if (actionId==='plan-remove') return confirmRemoval('scenarios/'+plan._id,'Remove “'+esc(plan.scenarioName)+'” from your saved scenarios?');
  if (actionId==='plan-load') {
    applyCuts(plan.categoryAdjustments,plan.linkedGoalId);
    $('#sliders').scrollIntoView({block:'center'});
    toast('Percentages applied to the live spending totals');
  }
}
export function applyCuts(rows,goalId) {
  if (!$('#sliders') || !rows) return;
  state.data.stats.breakdown.forEach((c,i)=>{
    $('#cut-'+i).value=rows.find(r=>r.categoryId===c._id)?.percent || 0;
  });
  if ($('#sim-goal') && [...$('#sim-goal').options].some(o=>o.value===goalId)) $('#sim-goal').value=goalId;
  $('#cut-0').dispatchEvent(new Event('input',{bubbles:true}));
}
