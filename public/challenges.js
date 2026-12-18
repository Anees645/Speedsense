import { $, state, esc, action, bar, empty, icon, iconButton, byId, isoMonth, monthText, money, request } from './ui.js';
import { field, input, dialog, confirmRemoval } from './forms.js';
import { options } from './transactions.js';

const types = {
  noSpend:['No-spend days','calendar-check','Mindful spender','Days without expenses',3],
  category:['Category limit','shopping-basket','Limit keeper','Spending limit (PKR)',15000],
  savings:['Monthly savings','piggy-bank','Goal builder','Amount to save (PKR)',10000],
  budget:['Three months in budget','trophy','Budget streak'],
  small:['Cut small purchases','coins','Small wins','Reduction (%)',20]
};
function challengeCard(c) {
  const earned = c.status==='Earned';
  const tone = earned ? 'ok' : c.status==='Missed' ? 'risk' : c.status==='Needs data' ? 'wait' : '';
  const start = isoMonth(c.startDate), end = isoMonth(c.endDate);
  const period = monthText(start,true) + (start===end ? '' : ' – '+monthText(end,true));
  const title = c.categoryId ? esc(byId(c.categoryId)?.categoryName)+' limit' : esc(c.challengeName);
  const spendingLimit = ['category','small'].includes(c.challengeType);
  return `<article class="card section challenge-card">
    <div class="spread"><div class="row"><span class="pill ${tone}">${c.status}</span><small>${period}</small></div>
      ${iconButton('challenge-delete','Remove challenge','trash-2',`data-id="${c._id}"`)}</div>
    <h2>${title}</h2><b>${esc(c.label)}</b>
    ${c.status==='Needs data' ? '' : bar(c.percent,earned ? 'var(--mint)' : c.status==='Missed' ? '#d56b51' : 'var(--purple)')}
    <small>${esc(c.detail)}${spendingLimit && c.status==='In progress' ? ' The bar shows the limit used.' : ''}</small>
    <div class="row badge-label ${earned?'green':''}">${icon(earned?'medal':'lock-keyhole',15)} ${esc(c.achievementBadge)}</div>
  </article>`;
}
export function challengesPage() {
  const all=state.data.challenges;
  const medals=all.filter(c=>c.status==='Earned');
  const active=all.filter(c=>c.status==='In progress'||c.status==='Needs data');
  const closed=all.filter(c=>!active.includes(c));
  const shelf=Object.entries(types).map(([type,[,symbol,name]])=>{
    const wins=medals.filter(c=>c.challengeType===type).length;
    return `<div class="award ${wins?'won':''}"><span>${icon(symbol,23)}</span>
      <b>${name}</b><small>${wins ? 'Earned × '+wins : 'Locked'}</small></div>`;
  }).join('');
  const add=action('challenge-add','New challenge','plus');
  return `<section class="card section"><div class="spread driver-head"><h2>My badges</h2>${add}</div>
    <div class="badge-shelf">${shelf}</div>
    <small>Badges follow your recorded transactions. Editing a record can change a result.</small>
    </section>
    ${all.length ? [ [active,'In progress'],[closed,'Results'] ].map(([items,heading])=>items.length ?
      `<section><h2>${heading} (${items.length})</h2><div class="plans-grid">${items.map(challengeCard).join('')}</div></section>` : '').join('') :
      `<section class="card section">${empty('flag','Choose your first challenge','Try three days without expenses or save towards a goal.')}</section>`}`;
}

function updateFields() {
  const key = $('#challenge-choice').value;
  const [,,,label,initial]=types[key];
  const help = {
    noSpend:'Count completed days without expense entries from your first record that month. Today is still open.',
    category:'Finish the month at or below your spending limit for one category.',
    savings:'Reach the target by recording contributions to any savings goals in the chosen month.',
    budget:'Stay within your total budget for three consecutive months. Each month needs a budget and recorded transactions.',
    small:'Reduce the total spent on purchases of '+money(state.data.stats.smallLimit)+' or less compared with the full preceding month.'
  };
  const max=key==='noSpend' ? 31 : key==='small' ? 100 : 1000000000;
  $('#challenge-fields').innerHTML=(key==='category' ? field('Category',
    `<select name="categoryId">${options(state.data.categories.map(c=>[c._id,c.categoryName]))}</select>`) : '')+
    (label ? field(label,input('targetValue',initial,`type="number" required min="1" max="${max}" step="1"`)) : '')+
    `<p class="notice">${esc(help[key])}</p>`;
}
export function challengeAction(button) {
  if(button.dataset.action==='challenge-delete') {
    return confirmRemoval('challenges/'+button.dataset.id,
      'This removes the challenge and its badge credit. Your transactions and budgets will stay unchanged.');
  }
  const content = field('Challenge',`<select id="challenge-choice" name="challengeType">${options(Object.entries(types).map(([k,[n]])=>[k,n]))}</select>`)+
    field('Starting month',input('month',isoMonth(state.today),`type="month" required min="2000-01" max="${isoMonth(state.today)}"`))+
    '<div id="challenge-fields"></div>';
  dialog('New challenge',content,'Start challenge',async values=>{
    if(values.targetValue) values.targetValue=Number(values.targetValue);
    await request('challenges','POST',values);
    return 'Challenge added';
  });
  $('#challenge-choice').onchange=updateFields;
  updateFields();
}
