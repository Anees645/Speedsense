import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import mongoose from 'mongoose';
import { temporaryDatabase, connect } from '../src/database.js';
import { createApp } from '../src/app.js';
import { today } from '../src/validation.js';
import { Transaction } from '../src/models.js';
import { budgetPosition } from '../public/allowance.js';

let replica, server, api;
const day = today();
const month = day.slice(0,7);
const path = 'overview?month=' + month;
const password = 'TestPassword-42';
const person = email => ({email,fullName:'Test Student',password});
const payment = { transactionDate:day, paymentMethod:'Cash', amount:500 };

before(async () => {
  replica = await temporaryDatabase();
  await connect(replica.getUri());
  server = createApp({ secret:randomBytes(32).toString('hex') }).listen(0,'127.0.0.1');
  await once(server,'listening');
  api = 'http://127.0.0.1:' + server.address().port + '/api/';
});
after(async () => {
  server?.close();
  await mongoose.disconnect();
  await replica?.stop();
});
function client() {
  let cookie = '';
  return async (url, method = 'GET', body, expected = 200) => {
    const res = await fetch(api + url, {method,headers:{'Content-Type':'application/json',cookie},
      body:method === 'GET' ? undefined : JSON.stringify(body || {})});
    const data = await res.json();
    assert.equal(res.status,expected,method + ' ' + url + ' → ' + JSON.stringify(data).slice(0,220));
    if (res.headers.has('set-cookie')) cookie = res.headers.get('set-cookie').split(';')[0];
    return data;
  };
}
test('MongoDB rejects a negative amount even when bypassing Mongoose', async () => {
  const invalid = { ...payment, transactionDate:new Date(), amount:-10, type:'income',
    description:'Invalid payment', userId:new mongoose.Types.ObjectId() };
  await assert.rejects(Transaction.collection.insertOne(invalid), { code:121 });
});
test('Registration, session, logout, wrong password and login', async () => {
  const call = client();
  const input = person('login@example.test');
  await call(path,'GET',null,401);
  const session = await call('register','POST',input);
  assert.equal(session.user.email,input.email);
  assert.equal(session.user.passwordHash,undefined);
  assert.equal((await call(path)).categories.length,8);
  await call('logout','POST');
  await call(path,'GET',null,401);
  await call('login','POST',{...input,password:'incorrect'},401);
  await call('login','POST',input);
  assert.equal((await call('session')).user.fullName,input.fullName);
  assert.equal((await call('session')).demo,false);
  await call('register','POST',input,409);
});
test('Only owned records can be changed. Income, expenses and monthly limits stay distinct', async () => {
  const call = client(), other = client();
  await call('register','POST',person('one@example.test'));
  await other('register','POST',person('two@example.test'));
  const category = await call('categories','POST',{categoryName:'Pets'},201);
  const categoryId = category._id;
  await call('categories','POST',{categoryName:'pets'},409);
  const entry = {...payment,type:'expense',categoryId,description:'Cat food',amount:230};
  await other('transactions','POST',entry,400);
  await call('transactions','POST',{...entry,amount:1.5},400);
  const tx = await call('transactions','POST',entry,201);
  await other('transactions/'+tx._id,'DELETE',{},404);
  await other('transactions/'+tx._id,'PUT',{...entry,type:'income'},404);
  await call('transactions','POST',{...entry,type:'income',description:'Allowance',amount:5000},201);
  assert.equal((await other(path)).stats.spent,0);
  const d = await call(path);
  assert.equal(d.stats.spent,230);
  assert.equal(d.stats.income,5000);
  assert.equal(d.stats.small[0].total,230);
  assert.equal(d.stats.breakdown[0].name,'Pets');
  await call('transactions/'+tx._id,'PUT',{...entry,amount:450});
  assert.equal((await call(path)).stats.spent,450);
  const budget = { totalBudget:900, categoryBudgets:[{categoryId,limit:700}] };
  await call('budgets/'+month,'PUT',{...budget,totalBudget:500},400);
  await call('budgets/'+month,'PUT',budget);
  await call('budgets/'+month,'PUT',{...budget,totalBudget:1200});
  assert.equal((await call(path)).budget.totalBudget,1200);
  await call('transactions/'+tx._id,'DELETE');
  assert.equal((await call(path)).stats.spent,0);
});
test('Concurrent contributions cannot overshoot a goal. A reversal updates both collections', async () => {
  const call = client();
  await call('register','POST',person('goal@example.test'));
  const g = await call('goals','POST',{goalName:'Tuition',targetAmount:800},201);
  const url = 'goals/'+g._id+'/contributions';
  const attempts = await Promise.allSettled([call(url,'POST',payment,201),call(url,'POST',payment,201)]);
  assert.equal(attempts.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(attempts.find(r=>r.status==='rejected').reason.actual,409);
  const d = await call(path);
  assert.equal(d.goals[0].currentAmount,500);
  assert.equal(d.transactions.length,1);
  assert.equal(d.stats.spent,0);
  assert.equal(d.stats.saved,500);
  await call('goals/'+g._id,'DELETE',{},409);
  await call('transactions/'+d.transactions[0]._id,'DELETE');
  const reversed = await call(path);
  assert.equal(reversed.stats.saved,0);
  assert.equal(reversed.goals[0].currentAmount,0);
  await call('goals/'+g._id,'DELETE');
});
test('Example history loads once and reconciles with the report', async () => {
  const call = client();
  await call('register','POST',person('sample@example.test'));
  await call('sample','POST',{},201);
  await call('sample','POST',{},409);
  const d = await call(path);
  assert.equal(d.stats.daily.reduce((a,b)=>a+b,0),d.stats.spent);
  assert.equal(d.stats.breakdown.reduce((sum,row)=>sum+row.total,0),d.stats.spent);
  assert.ok(d.stats.prior > 0);
  assert.equal(d.goals.length,2);
  assert.equal(d.bills.schedules.length,4);
  assert.equal(d.wishlist.length,3);
  assert.equal(d.scenarios.length,2);
  assert.equal(d.challenges.length,5);
  assert.ok(d.challenges.some(c=>c.challengeType==='savings' && c.status==='Earned'));
  assert.ok(d.bills.history.every(e=>e.name && e.transactionId && e.categoryId));
  assert.equal(d.canLoadSample,false);
});

test('Recurring bills handle two simultaneous payments, reversal, skip and restore', async () => {
  const a = client(), b = client();
  await a('register','POST',person('bills@example.test'));
  await b('register','POST',person('otherbills@example.test'));
  const categoryId = (await a(path)).categories[3]._id;
  const input = { billName:'Wi-Fi', frequency:'monthly', amount:900, firstDueDate:day, categoryId, isSubscription:true };
  const bill = await a('bills','POST',input,201);
  const url = 'bills/'+bill._id;
  await a('budgets/'+month,'PUT',{totalBudget:20000,categoryBudgets:[]});
  const record = { dueDate:day, status:'paid', amount:900, paymentMethod:'Cash' };
  assert.equal((await a(path)).bills.annualSubscriptions,10800);
  assert.equal((await a(path)).bills.reserved,900);
  const beforePay=budgetPosition(await a(path));
  assert.equal(beforePay.available,19100);
  await b(url+'/record','POST',record,404);
  await a(url+'/record','POST',{...record,dueDate:'1999-01-01'},400);
  const results = await Promise.allSettled([a(url+'/record','POST',record,201),a(url+'/record','POST',record,201)]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(results.find(r=>r.status==='rejected').reason.actual,409);
  const paid = await a(path);
  assert.equal(paid.stats.spent,900);
  assert.equal(paid.bills.reserved,0);
  assert.deepEqual(budgetPosition(paid),beforePay);
  assert.equal(paid.bills.history[0].transactionId,paid.transactions[0]._id);
  await a(url,'PUT',{...input,billName:'Wi-Fi plus',categoryId:paid.categories[1]._id});
  const afterEdit=await a(path);
  assert.equal(afterEdit.bills.history[0].name,'Wi-Fi');
  assert.equal(afterEdit.bills.history[0].categoryId,categoryId);
  await a(url,'PUT',{...input,frequency:'yearly'},400);
  await a(url,'DELETE',{},409);
  await a('transactions/'+paid.transactions[0]._id,'PUT',{...payment,type:'income',description:'Oops'},404);
  await a('transactions/'+paid.transactions[0]._id,'DELETE');
  const reversed = await a(path);
  assert.equal(reversed.stats.spent,0);
  assert.equal(reversed.bills.reserved,900);
  assert.deepEqual(budgetPosition(reversed),beforePay);
  await a(url+'/record','POST',{dueDate:day,status:'skipped'},201);
  assert.equal((await a(path)).bills.reserved,0);
  assert.equal(budgetPosition(await a(path)).available,20000);
  await a(url+'/restore','POST',{dueDate:day});
  await a(url+'/stop','POST');
  assert.equal((await a(path)).bills.open.length,1);
  assert.equal((await a(path)).bills.annualSubscriptions,0);
});


test('Wishlist checks owner and price. Purchasing and undoing each affect exactly one ledger entry', async () => {
  const a=client(), b=client();
  await a('register','POST',person('wishes@example.test'));
  await b('register','POST',person('otherwishes@example.test'));
  const start=await a(path);
  assert.equal(start.dailyMinimum,500);
  await a('wishlist/minimum','PUT',{dailyMinimum:720});
  const item={productName:'Headphones',categoryId:start.categories[2]._id,estimatedPrice:8500,priority:'High'};
  await b('wishlist','POST',item,400);
  const wish=await a('wishlist','POST',item,201);
  const url='wishlist/'+wish._id;
  const after=await a(path);
  assert.equal(after.stats.spent,0);
  assert.equal(after.dailyMinimum,720);
  await b(url,'PUT',{...item,categoryId:(await b(path)).categories[0]._id},404);
  const pay={amount:8500,paymentMethod:'Card'};
  await b(url+'/purchase','POST',pay,409);
  await a(url+'/purchase','POST',{...pay,amount:4000},409);
  const purchased=await a(url+'/purchase','POST',pay,201);
  await a(url+'/purchase','POST',pay,409);
  await a(url,'DELETE',{},404);
  const paid=await a(path);
  assert.equal(paid.stats.spent,8500);
  assert.equal(paid.wishlist[0].status,'purchased');
  await a('transactions/'+purchased.transactionId,'DELETE');
  const reversed=await a(path);
  assert.equal(reversed.stats.spent,0);
  assert.equal(reversed.wishlist[0].status,'planned');
  assert.equal(reversed.wishlist[0].transactionId,undefined);
  await a(url,'DELETE');
});


test('Behaviour analysis partitions monthly totals, handles range edges and respects optional categories',async()=>{
  const a=client();
  await a('register','POST',person('habits@example.test'));
  const categoryId=(await a(path)).categories[0]._id;
  for (const [i,amount] of [300,301,1000,1001,5000,5001].entries()) {
    await a('transactions','POST',{...payment, amount, categoryId, description:'Coffee',type:'expense',
      paymentMethod:i%2?'Cash':'Card', merchant:i%2?'Cafe':'CAFE',
      transactionDate:'2024-03-0'+(i+1)},201);
  }
  await a('transactions','POST',{...payment,categoryId,description:'Dinner',type:'expense',transactionDate:'2024-02-29'},201);
  const url='overview?month=2024-03';
  assert.equal((await a(url)).stats.repeats.length,0);
  await a('categories/'+categoryId+'/optional','PUT',{isOptional:true});
  const {stats:s}=await a(url);
  assert.deepEqual(s.ranges.map(r=>r.count),[1,2,2,1]);
  assert.equal(s.prior,500);
  assert.equal(s.running[0],300);
  assert.equal(s.running.at(-1),s.spent);
  assert.equal(s.lastRunning.at(-1),500);
  assert.equal(s.merchants[0].count,6);
  assert.equal(s.methods.length,2);
  assert.equal(s.repeats[0].total,s.spent);
  assert.equal(s.week.weekend.days,10);
  assert.equal(s.week.weekend.total,1301);
  assert.equal(s.week.weekday.total+s.week.weekend.total,s.spent);
});


test('Saved plans use verified totals and preserve the original baseline when expenses change',async()=>{
  const a=client(),b=client();
  await a('register','POST',person('plans@example.test'));
  await b('register','POST',person('otherplans@example.test'));
  const categoryId=(await a(path)).categories[0]._id;
  const expense={...payment,categoryId,type:'expense',description:'Dinner',amount:8000};
  const t=await a('transactions','POST',expense,201);
  const goal=await a('goals','POST',{goalName:'Trip',targetAmount:12000,monthlyContribution:2000},201);
  const data={month,scenarioName:'Travel savings',goalId:goal._id,cuts:[{categoryId,original:8000,percent:20}]};
  const p=await a('scenarios','POST',{...data,projectedSavings:50000},201);
  assert.equal(p.projectedSavings,1600);
  assert.equal(p.projectedExpenses,6400);
  assert.equal(p.monthsBefore,6);
  assert.equal(p.monthsAfter,4);
  await a('scenarios','POST',data,409);
  await a('scenarios','POST',{...data,cuts:[{categoryId,original:8000,percent:110}]},400);
  await b('scenarios/'+p._id,'DELETE',{},404);
  await a('transactions/'+t._id,'PUT',{...expense,amount:4000});
  await a('scenarios','POST',{...data,scenarioName:'Stale data'},409);
  const report=await a(path);
  assert.equal(report.stats.spent,4000);
  assert.equal(report.scenarios[0].originalExpenses,8000);
  assert.equal(report.goals[0].currentAmount,0);
  await a('scenarios/'+p._id,'DELETE');
});


test('All five challenges check calendar periods and recompute after ledger corrections', async () => {
  const a=client(), b=client();
  await a('register','POST',person('badges@example.test'));
  await b('register','POST',person('stranger@example.test'));
  const categoryId=(await a(path)).categories[0]._id;
  const enroll = (challengeType,targetValue,extra={}) =>
    a('challenges','POST',{month:'2024-02',challengeType,targetValue,...extra},201);
  const lookup = async () => Object.fromEntries((await a(path)).challenges.map(c=>[c.challengeType,c]));
  const entry=await enroll('noSpend',28);
  await enroll('category',400,{categoryId});
  await enroll('savings',10000);
  await enroll('small',20);
  await enroll('budget',3,{month:'2023-12'});
  assert.ok(Object.values(await lookup()).every(c=>c.status==='Needs data'));
  await a('challenges','POST',{month:'2024-02',challengeType:'noSpend',targetValue:2},409);
  await a('challenges','POST',{month:'2024-02',challengeType:'noSpend',targetValue:30},400);
  await a('challenges','POST',{month:'2024-02',challengeType:'small',targetValue:101},400);
  await b('challenges','POST',{month:'2024-02',challengeType:'category',targetValue:400,categoryId},400);
  await b('challenges/'+entry._id,'DELETE',{},404);
  const add = (transactionDate,amount) => a('transactions','POST',{
    ...payment,categoryId,type:'expense',description:'Lunch',transactionDate,amount},201);
  await add('2023-12-05',500);
  await add('2024-01-03',250);
  await add('2024-02-01',200);
  const g = await a('goals','POST',{goalName:'Car',targetAmount:15000},201);
  await a('goals/'+g._id+'/contributions','POST',{...payment,amount:10000,transactionDate:'2024-02-01'},201);
  for(const key of ['2023-12','2024-01','2024-02']) {
    await a('budgets/'+key,'PUT',{totalBudget:500,categoryBudgets:[]});
  }
  const earned=await lookup();
  assert.equal(earned.noSpend.value,28);
  assert.equal(earned.small.goal,200);
  assert.equal(earned.budget.value,3);
  assert.ok(Object.values(earned).every(c=>c.status==='Earned'));
  const extra=await add('2024-02-29',300);
  const revised=await lookup();
  for (const name of ['noSpend','small','category']) assert.equal(revised[name].status,'Missed');
  assert.equal(revised.budget.status,'Earned');
  await add('2023-12-26',1);
  assert.equal((await lookup()).budget.status,'Missed');
  await a('transactions/'+extra._id,'DELETE');
  const saving=(await a('overview?month=2024-02')).transactions.find(t=>t.type==='saving');
  await a('transactions/'+saving._id,'DELETE');
  const final=await lookup();
  assert.equal(final.small.status,'Earned');
  assert.equal(final.savings.status,'Missed');
  assert.equal(final.noSpend.status,'Earned');
  await a('challenges/'+entry._id,'DELETE');
  assert.equal((await lookup()).noSpend,undefined);
});
test('Today never counts as a completed no-spend day and a monthly cap cannot be earned early', async () => {
  const a=client();
  await a('register','POST',person('active@example.test'));
  const categoryId=(await a(path)).categories[0]._id;
  await a('transactions','POST',{...payment,type:'income',description:'Allowance'},201);
  await a('challenges','POST',{month,challengeType:'category',categoryId,targetValue:1000},201);
  await a('challenges','POST',{month,challengeType:'noSpend',targetValue:1},201);
  const d=await a(path);
  assert.equal(d.challenges.length,2);
  assert.ok(d.challenges.every(c=>c.value===0 && c.status==='In progress'));
});

