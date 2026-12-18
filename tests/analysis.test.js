import test from 'node:test';
import assert from 'node:assert/strict';
import { period, parseDay } from '../src/validation.js';
import { forecast, unusualAmount } from '../src/analytics.js';

test('Calendar boundaries include leap days and handle a shorter previous month', () => {
  const feb = period('2024-02','2024-03-01');
  assert.equal(feb.days, 29);
  assert.equal(feb.next.toISOString().slice(0,10),'2024-03-01');
  assert.equal(period('2024-03','2024-03-31').previousEnd.toISOString().slice(0,10),'2024-03-01');
  assert.equal(period('2025-01','2025-01-09').previousEnd.toISOString().slice(0,10),'2024-12-10');
  assert.throws(() => parseDay('2025-02-29'));
});
test('Forecast waits for both a minimum history and a minimum number of days', () => {
  const now = period('2025-06','2025-06-10');
  assert.equal(forecast(10000, 7, now),30000);
  assert.equal(forecast(10000, 4, now),null);
  assert.equal(forecast(10000, 7, period('2025-06','2025-06-04')),null);
  assert.equal(forecast(10000, 7, period('2025-05','2025-06-10')),null);
});
test('An unusual amount has to exceed both thresholds with a usable baseline', () => {
  assert.equal(unusualAmount(10000, {count:4,mean:500,sd:75}),false);
  assert.equal(unusualAmount(1000, {count:7,mean:500,sd:75}),false);
  assert.equal(unusualAmount(1001, {count:7,mean:500,sd:75}),true);
  assert.equal(unusualAmount(1100, {count:7,mean:500,sd:350}),false);
});

import { billSummary, dueOn } from '../src/bills.js';
test('Calendar billing includes arrears, clamps short months and restores the original due day', () => {
  const bill = { firstDueDate:parseDay('2024-01-31'), amount:500, frequency:'monthly', paymentHistory:[] };
  assert.equal(dueOn(bill,1).toISOString().slice(0,10),'2024-02-29');
  assert.equal(dueOn(bill,2).toISOString().slice(0,10),'2024-03-31');
  const summary = billSummary([bill],'2024-03-02');
  assert.equal(summary.reserved,1500);
  assert.equal(summary.overdue,2);
  assert.equal(dueOn({...bill,frequency:'quarterly'},1).toISOString().slice(0,10),'2024-04-30');
  assert.equal(dueOn({...bill,frequency:'yearly',firstDueDate:parseDay('2024-02-29')},1).toISOString().slice(0,10),'2025-02-28');
});


import { budgetPosition } from '../public/allowance.js';
test('Price assessment includes today and reserves each outstanding bill exactly once',()=>{
  const data={ days:31, elapsed:17, current:true, budget:{totalBudget:40000}, dailyMinimum:500,
    stats:{spent:23000}, bills:{reserved:6000} };
  assert.equal(budgetPosition(data,8000).daily,200);
  assert.equal(budgetPosition(data,8000).status,'Consider postponing');
  assert.equal(budgetPosition(data,3500).status,'Affordable');
  assert.equal(budgetPosition(data,11001).status,'Over budget');
  assert.equal(budgetPosition({...data,budget:null}),null);
  assert.equal(budgetPosition({...data,current:false}),null);
  assert.equal(budgetPosition({...data,elapsed:31}).daily,11000);
  assert.deepEqual(budgetPosition(data),budgetPosition({...data,stats:{spent:29000},bills:{reserved:0}}));
});

