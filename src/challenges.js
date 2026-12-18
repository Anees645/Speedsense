import { Router } from 'express';
import { Budget, Category, Challenge, Transaction } from './models.js';
import { check, objectId, parseDay, period, rupees, today } from './validation.js';
import { SMALL_LIMIT } from './rules.js';

const types = {
  noSpend: ['No-spend days', 'Mindful spender'],
  category: ['Category limit', 'Limit keeper'],
  savings: ['Monthly savings', 'Goal builder'],
  budget: ['Three months in budget', 'Budget streak'],
  small: ['Cut small purchases', 'Small wins']
};
const monthKey = date => date.toISOString().slice(0,7);
const money = n => 'Rs ' + n.toLocaleString('en-US');

export function challengeData(userId, input) {
  const { challengeType:type, month } = input;
  check(typeof type === 'string' && Object.hasOwn(types,type),'Choose a challenge.');
  const p = period(month);
  check(month <= today().slice(0,7),'Choose the current month or an earlier one.');
  const targetValue = type === 'budget' ? 3 : rupees(input.targetValue);
  if (type === 'noSpend') check(targetValue <= p.days,'Choose a number of days within this month.');
  if (type === 'small') check(targetValue <= 100,'Choose a reduction between 1% and 100%.');
  const [challengeName,achievementBadge] = types[type];
  return { userId, challengeName, achievementBadge, challengeType:type, targetValue,
    categoryId:type === 'category' ? objectId(input.categoryId) : undefined,
    startDate:p.start, endDate:new Date(Date.UTC(p.year,p.month + (type === 'budget' ? 2 : 0),0)) };
}

export const challengesApi = Router();
challengesApi.post('/', async (req,res) => {
  const entry = challengeData(req.userId,req.body ?? {});
  if (entry.categoryId) check(await Category.exists({_id:entry.categoryId,userId:req.userId}),'Choose one of your categories.');
  res.status(201).json(await Challenge.create(entry));
});
challengesApi.delete('/:id', async (req,res) => {
  const result = await Challenge.deleteOne({_id:objectId(req.params.id),userId:req.userId});
  check(result.deletedCount,'Challenge not found.',404);
  res.json({ok:true});
});

function evaluate(ch, months, now) {
  const p = period(monthKey(ch.startDate),now);
  const m = months.get(p.key);
  const ended = ch.endDate.toISOString().slice(0,10) < now;
  const target = ch.targetValue;
  const result = (status, value, goal, label, detail) => ({
    ...ch, status, value, goal, label, detail,
    percent: goal > 0 ? Math.min(100, Math.floor(100*value/goal)) : status === 'Earned' ? 100 : 0
  });
  const unavailable = text => result('Needs data',0,0,'Waiting for records',text);
  const progress = (value, label, detail) =>
    result(value >= target ? 'Earned' : ended ? 'Missed' : 'In progress',value,target,label,detail);
  if (ch.challengeType === 'budget') {
    const keys = [0,1,2].map(i=>monthKey(new Date(Date.UTC(p.year,p.month-1+i,1))));
    const started = keys.filter(k=>k<=now.slice(0,7));
    const over = started.find(k=>months.get(k)?.budget && months.get(k).spent > months.get(k).budget);
    const missing = started.find(k=>!months.get(k)?.budget || !months.get(k).firstDay);
    const count = started.filter(k=>k < now.slice(0,7) && months.get(k)?.firstDay &&
      months.get(k).spent <= months.get(k).budget).length;
    const status = over ? 'Missed' : missing ? 'Needs data' : count===3 ? 'Earned' : 'In progress';
    return result(status,count,3,count+' of 3 months completed',over ? 'Over budget in '+over+'.' :
      missing ? 'Add a budget and transactions for '+missing+'.' : 'Each month counts after it closes within budget.');
  }
  if (!m?.firstDay) return unavailable('Add transactions for '+p.key+' to measure this challenge.');
  if (ch.challengeType === 'savings') {
    return progress(m.saved,money(m.saved)+' of '+money(target),'Counts contributions to all savings goals this month.');
  }
  if (ch.challengeType === 'noSpend') {
    const through = p.current ? p.elapsed-1 : p.days;
    let count = 0;
    for (let d=m.firstDay;d<=through;d++) if (!m.expenseDays.has(d)) count++;
    return progress(count,count+' of '+target+' days','Completed days without expenses since the first record this month.');
  }
  let cap, value, detail;
  if (ch.challengeType === 'category') {
    cap = target;
    value = m.categories.get(String(ch.categoryId)) || 0;
    detail = 'Stay within the category limit through month-end.';
  } else {
    const previous = months.get(monthKey(p.previous))?.small;
    if (!previous) return unavailable('A previous month with purchases of '+money(SMALL_LIMIT)+' or less is needed.');
    cap = Math.floor(previous*(100-target)/100);
    value = m.small;
    detail = target+'% below last month’s '+money(previous)+' in expenses of '+money(SMALL_LIMIT)+' or less.';
  }
  return result(value>cap ? 'Missed' : ended ? 'Earned' : 'In progress',value,cap,
    money(value)+' spent · '+money(cap)+' limit',detail);
}

export async function challengeProgress(userId,now=today()) {
  const entries = await Challenge.find({userId}).sort({startDate:-1,_id:-1}).lean();
  if (!entries.length) return [];
  const earliest = period(monthKey(entries.at(-1).startDate),now).previous;
  const [daily,budgets] = await Promise.all([
    Transaction.aggregate([
      { $match:{userId,transactionDate:{$gte:earliest,$lte:parseDay(now)}} },
      { $group:{
        _id:{day:{$dateToString:{format:'%Y-%m-%d',date:'$transactionDate'}},category:'$categoryId',type:'$type'},
        amount:{$sum:'$amount'}, small:{$sum:{$cond:[{$lte:['$amount',SMALL_LIMIT]},'$amount',0]}}
      }}
    ]),
    Budget.find({userId,year:{$gte:earliest.getUTCFullYear()}}).select('year month totalBudget').lean()
  ]);
  const months = new Map();
  function get(key) {
    if (!months.has(key)) months.set(key,{spent:0,saved:0,small:0,expenseDays:new Set(),categories:new Map()});
    return months.get(key);
  }
  for (const b of budgets) get(b.year+'-'+String(b.month).padStart(2,'0')).budget=b.totalBudget;
  for (const row of daily) {
    const { day,type,category }=row._id;
    const m=get(day.slice(0,7)), d=Number(day.slice(8));
    m.firstDay=Math.min(m.firstDay || 32,d);
    if (type==='saving') m.saved+=row.amount;
    if (type!=='expense') continue;
    m.expenseDays.add(d);
    m.spent+=row.amount;
    m.small+=row.small;
    const id=String(category);
    m.categories.set(id,(m.categories.get(id)||0)+row.amount);
  }
  return entries.map(c=>evaluate(c,months,now));
}
