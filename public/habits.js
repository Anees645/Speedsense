import { state, $, icon, action, esc, money, pct, num, bar, jump, byId } from './ui.js';
import { options } from './transactions.js';

export function insightTabs() {
  return `<div class="tab-row" role="group" aria-label="Insight views">
    ${action('summary-tab','Monthly overview','chart-no-axes-combined','tab',`aria-pressed="${!state.habits}"`)}
    ${action('habits-tab','Spending habits','scan-search','tab',`aria-pressed="${!!state.habits}"`)}
  </div>`;
}
const signedPct=(a,b)=>{
  const change=(a/b-1)*100;
  return (change>0?'+':'')+Number(change.toFixed(1))+'%';
};
function driverList(s) {
  const ids=[...new Set([...s.breakdown,...s.priorCategories].map(c=>c._id))];
  return ids.map(id=>{
    const current=s.breakdown.find(c=>c._id===id) || {total:0,count:0};
    const previous=s.priorCategories.find(c=>c._id===id) || {total:0,count:0};
    return {id,current,previous};
  }).sort((a,b)=>Math.abs(b.current.total-b.previous.total)-Math.abs(a.current.total-a.previous.total));
}
export function explainChange() {
  const selected=$('#driver-category');
  if (!selected) return;
  const {current:a,previous:b}=driverList(state.data.stats).find(c=>c.id===selected.value);
  const row=(name,previous,current,delta)=>`<div class="driver-line">
    <span>${name}</span><span>${previous}</span><b>${current}</b><b>${delta}</b></div>`;
  const before=b.count?b.total/b.count:0;
  const after=a.count?a.total/a.count:0;
  let message;
  if (!b.count) message='No spending was recorded for this category in the comparison period.';
  else if (!a.count) message='No spending was recorded for this category in the selected period.';
  else {
    // First change the purchase count at the previous average, then change the average.
    const frequency=Math.round((a.count-b.count)*before);
    const average=a.total-b.total-frequency;
    const reason=n=>n===0?'had no effect after rounding':(n>0?'added ':'reduced spending by ')+money(Math.abs(n));
    const difference=Math.abs(a.count-b.count);
    const countNote=difference ? `At the previous average, ${difference} ${a.count>b.count?'more':'fewer'} purchase${difference===1?'':'s'} ${reason(frequency)}.` :
      `You made ${a.count} purchase${a.count===1?'':'s'} in each period.`;
    const amountNote=before===after?'The average purchase amount stayed the same.' :
      `The ${after>before?'higher':'lower'} average purchase amount ${reason(average)}.`;
    message=countNote+' '+amountNote;
  }
  $('#drivers').innerHTML=`<div class="driver-table">${row('Measure','Previous','Selected','Change')}
    ${row('Total',money(b.total),money(a.total),b.total?signedPct(a.total,b.total):'—')}
    ${row('Purchases',num(b.count),num(a.count),b.count?signedPct(a.count,b.count):'—')}
    ${row('Avg. amount',before?money(before):'—',after?money(after):'—',before && after?signedPct(after,before):'—')}</div>
    <div class="notice">${icon('lightbulb')}<span>${message}</span></div>`;
}
function metric(label,value,detail,color,percent) {
  return `<div class="habit-metric"><div class="spread"><b>${label}</b><b>${value}</b></div>
    ${percent===undefined?'':bar(percent,color)}<small>${detail}</small></div>`;
}
export function habitsPage() {
  const d=state.data, s=d.stats;
  const cash=s.methods.find(m=>m._id==='Cash')?.total || 0;
  const digital=s.spent-cash;
  const averages=['weekday','weekend'].map(k=>s.week[k].days ? s.week[k].total/s.week[k].days : 0);
  const buckets=[[0,'Up to Rs 300'],[301,'Rs 301–1,000'],[1001,'Rs 1,001–5,000'],[5001,'Over Rs 5,000']];
  return `<section class="card section">
      <div class="spread driver-head"><h2>What changed?</h2>
        <select class="compact" id="driver-category" aria-label="Category to compare">${options(
          driverList(s).map(c=>[c.id,byId(c.id).categoryName]))}</select></div>
      <p class="sub">${d.current?'Month to date compared with the same part of last month.':'Selected month compared with the preceding month.'} The largest change is shown first.</p>
      <div id="drivers"></div>
    </section>
    <div class="goals">
      <section class="card section"><h2>Weekdays and weekends</h2><p class="sub">Average per calendar day, including days with no expenses.</p>
        ${['weekday','weekend'].map((key,i)=>{
          const group=s.week[key];
          return metric(i?'Weekend':'Weekday',group.days?money(averages[i])+'/day':'—',
            group.days ? money(group.total)+' across '+group.days+' days' : 'No days yet',
            i?'#279c87':'var(--purple)',pct(averages[i],Math.max(...averages)));
        }).join('')}
      </section>
      <section class="card section"><h2>Cash and digital payments</h2><p class="sub">The percentage shows the share of spending.</p>
        ${metric('Cash',money(cash),pct(cash,s.spent)+'% of spending','#279c87',pct(cash,s.spent))}
        ${metric('Digital',money(digital),pct(digital,s.spent)+'% of spending','var(--purple)',pct(digital,s.spent))}
        <small>${s.methods.filter(m=>m._id!=='Cash').map(m=>esc(m._id)+' · '+money(m.total)).join(' / ')}</small>
      </section>
      <section class="card section"><h2>Frequent merchants</h2><p class="sub">Top five by number of purchases with a merchant recorded.</p>
        ${s.merchants.map(m=>metric(esc(m.name),money(m.total),m.count+(m.count===1?' purchase':' purchases'))).join('') ||
          '<p class="muted">Add a merchant in the transaction form to see it here.</p>'}
      </section>
      <section class="card section"><h2>Purchase sizes</h2><p class="sub">Count and total spending in each price range.</p>
        ${buckets.map(([min,label])=>{
          const bucket=s.ranges.find(b=>b._id===min);
          return metric(label,money(bucket?.total || 0),(bucket?.count || 0)+' purchases','var(--purple)',pct(bucket?.total||0,s.spent));
        }).join('')}
      </section>
    </div>
    <section class="card section"><div class="spread"><h2>Repeated optional purchases</h2>${jump('budgets','Choose categories')}</div>
      <p class="sub">At least two expenses with the same description in a category you marked optional. Showing up to five.</p>
      ${s.repeats.map(r=>metric(esc(r.description),money(r.total),esc(byId(r._id.category).categoryName)+' · '+r.count+' purchases')).join('') ||
        '<p class="muted">No repeated purchases in your optional categories for this month.</p>'}
    </section>`;
}
