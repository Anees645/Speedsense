import mongoose from 'mongoose';
import { Router } from 'express';
import { Category, RecurringBill, Transaction, paymentMethods } from './models.js';
import { check, clean, objectId, parseDay, period, rupees, today } from './validation.js';

export const billsApi = Router();
const intervals = { monthly: 1, quarterly: 3, yearly: 12 };
const iso = date => date.toISOString().slice(0,10);
const query = req => ({ _id: objectId(req.params.id), userId: req.userId });

export function dueOn(bill, occurrence) {
  const first = bill.firstDueDate;
  const month = first.getUTCMonth() + occurrence * intervals[bill.frequency];
  const last = new Date(Date.UTC(first.getUTCFullYear(), month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(first.getUTCFullYear(), month, Math.min(first.getUTCDate(), last)));
}

export function billSummary(bills, now = today()) {
  const month = period(now.slice(0,7), now);
  const open = [], history = [], schedules = [];
  let annualSubscriptions = 0;
  for (const bill of bills) {
    const id = bill._id;
    const events = new Map(bill.paymentHistory.map(e => [iso(e.dueDate), e]));
    const { paymentHistory, ...details } = bill;
    const basic = { billId:id, name:bill.billName, amount:bill.amount, categoryId:bill.categoryId };
    for (const event of events.values()) {
      history.push({ ...basic, ...event, dueDate:iso(event.dueDate), recordedOn:iso(event.recordedOn) });
    }
    let nextDueDate = null;
    for (let i = 0; ; i++) {
      const due = dueOn(bill,i);
      if (bill.stopBefore && due >= bill.stopBefore) break;
      if (events.has(iso(due))) continue;
      nextDueDate ??= iso(due);
      if (due >= month.next) break;
      open.push({ ...basic, dueDate:iso(due) });
    }
    const annual = bill.amount * 12 / intervals[bill.frequency];
    if (bill.isActive && bill.isSubscription) annualSubscriptions += annual;
    schedules.push({ ...details, nextDueDate, annual, hasHistory:events.size > 0 });
  }
  open.sort((a,b) => a.dueDate.localeCompare(b.dueDate));
  history.sort((a,b) => b.recordedOn.localeCompare(a.recordedOn) || b.dueDate.localeCompare(a.dueDate));
  return { open, history, schedules, annualSubscriptions,
    reserved:open.reduce((n,row) => n + row.amount, 0),
    overdue:open.filter(row => row.dueDate < now).length };
}

async function billData(req) {
  const b = req.body;
  const categoryId = objectId(b.categoryId);
  check(await Category.exists({ _id:categoryId, userId:req.userId }), 'Choose your own category.');
  check(typeof b.frequency === 'string' && Object.hasOwn(intervals,b.frequency), 'Choose a valid frequency.');
  return { billName:clean(b.billName,60,'bill name'), amount:rupees(b.amount), categoryId,
    firstDueDate:parseDay(b.firstDueDate), frequency:b.frequency, isSubscription:b.isSubscription === true };
}
billsApi.post('/', async (req,res) => {
  const data = await billData(req);
  res.status(201).json(await RecurringBill.create({ ...data, userId:req.userId }));
});
billsApi.put('/:id', async (req,res) => {
  const data = await billData(req);
  const bill = await RecurringBill.findOne(query(req));
  check(bill && bill.isActive, 'Active schedule not found.',404);
  if (bill.paymentHistory.length) {
    check(+bill.firstDueDate === +data.firstDueDate && bill.frequency === data.frequency,
      'A schedule with history keeps its dates. Stop it and add another to change the dates.');
  }
  const updated = await RecurringBill.findOneAndUpdate({ ...query(req), isActive:true, updatedAt:bill.updatedAt },
    { $set:data }, { returnDocument:'after', runValidators:true });
  check(updated, 'This schedule changed. Refresh and try again.',409);
  res.json(updated);
});
billsApi.delete('/:id', async (req,res) => {
  const deleted = await RecurringBill.findOneAndDelete({ ...query(req), paymentHistory: { $size:0 } });
  check(deleted, 'Only a schedule with no history can be deleted.',409);
  res.json({ ok:true });
});
billsApi.post('/:id/stop', async (req,res) => {
  const end = period(today().slice(0,7)).next;
  const updated = await RecurringBill.findOneAndUpdate({ ...query(req), isActive:true },
    { $set:{ isActive:false, stopBefore:end } });
  check(updated, 'Active schedule not found.',404);
  res.json({ ok:true });
});
billsApi.post('/:id/restore', async (req,res) => {
  const dueDate = parseDay(req.body.dueDate);
  const entry = { dueDate, status:'skipped' };
  const updated = await RecurringBill.updateOne({ ...query(req), paymentHistory:{ $elemMatch:entry } },
    { $pull:{ paymentHistory:entry } });
  check(updated.modifiedCount, 'Skipped date not found.',404);
  res.json({ ok:true });
});
billsApi.post('/:id/record', async (req,res) => {
  const { dueDate, status, paymentMethod } = req.body;
  const date = parseDay(dueDate), now = today();
  check(['paid','skipped'].includes(status),'Choose a valid action.');
  if (status === 'paid') check(paymentMethods.includes(paymentMethod),'Choose a payment method.');
  const event = await mongoose.connection.transaction(async session => {
    const bill = await RecurringBill.findOne(query(req)).session(session).lean();
    check(bill, 'Schedule not found.',404);
    const valid = billSummary([bill],now).open.some(item => item.dueDate === dueDate);
    check(valid, 'This date is already resolved or outside the current schedule.',409);
    const entry = { dueDate:date, status, recordedOn:parseDay(now), amount:bill.amount,
      name:bill.billName, categoryId:bill.categoryId };
    if (status === 'paid') {
      check(rupees(req.body.amount) === bill.amount, 'The amount changed. Refresh and confirm the new amount.',409);
      const tx = new Transaction({ userId:req.userId, type:'expense', amount:bill.amount,
        billId:bill._id, billDueDate:date, transactionDate:entry.recordedOn,
        categoryId:bill.categoryId, description:bill.billName, paymentMethod, tags:['bill'] });
      await tx.save({ session });
      entry.transactionId = tx._id;
    }
    const written = await RecurringBill.updateOne({ ...query(req), 'paymentHistory.dueDate':{ $ne:date } },
      { $push:{ paymentHistory:entry } }, { session, runValidators:true });
    check(written.modifiedCount, 'This bill is already resolved.',409);
    return entry;
  });
  res.status(201).json(event);
});
export async function reverseBill(tx, session) {
  const updated = await RecurringBill.updateOne({ _id:tx.billId, userId:tx.userId },
    { $pull:{ paymentHistory:{transactionId:tx._id} } }, {session});
  check(updated.modifiedCount, 'The linked bill payment could not be reversed.',409);
}
