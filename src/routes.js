import { Router } from 'express';
import mongoose from 'mongoose';
import { Category, Transaction, Budget, SavingsGoal, paymentMethods } from './models.js';
import { check, clean, objectId, parseDay, period, rupees, today } from './validation.js';
import { overview } from './analytics.js';
import { loadExample } from './sample.js';
import { billsApi, reverseBill } from './bills.js';
import { wishlistApi, reversePurchase } from './wishlist.js';
import { scenarioApi } from './scenarios.js';
import { challengesApi } from './challenges.js';

const api = Router();
api.use('/bills', billsApi);
api.use('/wishlist', wishlistApi);
api.use('/scenarios', scenarioApi);
api.use('/challenges',challengesApi);
const target = req => ({ userId: req.userId, _id: objectId(req.params.id) });
const missing = doc => check(doc, 'Record not found.', 404);

api.get('/overview', async (req, res) => res.json(await overview(req.userId, req.query.month)));
api.post('/sample', async (req, res) => {
  await loadExample(req.userId);
  res.status(201).json({ ok: true });
});

api.post('/categories', async (req, res) => {
  const { userId } = req;
  const categoryName = clean(req.body.categoryName, 32, 'category name');
  const count = await Category.countDocuments({ userId });
  check(count < 40, 'You can have up to 40 categories.');
  const colors = ['#418aca', '#db6d92', '#248886', '#b68646', '#905add', '#668c46'];
  const result = await Category.create({ userId, categoryName, color: colors[count % colors.length], icon: 'tag' });
  res.status(201).json(result);
});
api.put('/categories/:id/optional', async (req,res) => {
  check(typeof req.body.isOptional === 'boolean','Choose a spending preference.');
  const result=await Category.findOneAndUpdate(target(req),{ $set:{isOptional:req.body.isOptional} },
    { returnDocument:'after' });
  missing(result);
  res.json(result);
});

function payment(body) {
  check(paymentMethods.includes(body.paymentMethod), 'Choose a payment method.');
  const transactionDate = parseDay(body.transactionDate);
  check(body.transactionDate <= today(), 'Choose today or an earlier date.');
  return { transactionDate, amount: rupees(body.amount), paymentMethod: body.paymentMethod };
}
async function entry(userId, body) {
  check(['income', 'expense'].includes(body.type), 'Choose income or expense.');
  const categoryId = body.type === 'expense' ? objectId(body.categoryId) : null;
  if (categoryId) check(await Category.exists({ _id: categoryId, userId }), 'Choose your own category.');
  const tags = body.tags ?? [];
  check(Array.isArray(tags) && tags.length <= 6, 'Enter up to six tags.');
  return {
    ...payment(body), type: body.type, categoryId, tags: tags.map(tag => clean(tag, 24, 'tag')),
    description: clean(body.description, 90, 'description'), merchant: clean(body.merchant, 60, 'merchant', true)
  };
}
api.post('/transactions', async (req, res) => {
  const data = await entry(req.userId, req.body);
  res.status(201).json(await Transaction.create({ userId: req.userId, ...data }));
});
api.put('/transactions/:id', async (req, res) => {
  const data = await entry(req.userId, req.body);
  const result = await Transaction.findOneAndUpdate({ ...target(req), type: { $ne: 'saving' }, billId: null, wishlistId:null },
    { $set: data }, { returnDocument: 'after', runValidators: true });
  missing(result);
  res.json(result);
});
api.delete('/transactions/:id', async (req, res) => {
  // Undo a contribution and its effect on the goal together, or roll both changes back.
  await mongoose.connection.transaction(async session => {
    const doc = await Transaction.findOneAndDelete(target(req), { session });
    missing(doc);
    if (doc.billId) await reverseBill(doc, session);
    if (doc.wishlistId) await reversePurchase(doc,session);
    if (doc.type === 'saving') {
      const goal = await SavingsGoal.findOneAndUpdate({
        _id: doc.goalId, userId: req.userId, currentAmount: { $gte: doc.amount }
      }, { $inc: { currentAmount: -doc.amount } }, { session });
      check(goal, 'Could not reverse this contribution.', 409);
    }
  });
  res.json({ ok: true });
});

api.put('/budgets/:month', async (req, res) => {
  const { year, month } = period(req.params.month);
  const { userId } = req;
  const totalBudget = rupees(req.body.totalBudget);
  const rows = req.body.categoryBudgets;
  check(Array.isArray(rows) && rows.length <= 40, 'Check your category limits.');
  const categoryBudgets = rows.map(row => ({
    categoryId: objectId(row?.categoryId), limit: rupees(row?.limit)
  }));
  const owned = await Category.countDocuments({ userId, _id: { $in: categoryBudgets.map(c => c.categoryId) } });
  check(owned === rows.length, 'Use each of your categories only once.');
  check(categoryBudgets.reduce((s, item) => s + item.limit, 0) <= totalBudget,
    'The category limits add up to more than your monthly budget.');
  const result = await Budget.findOneAndUpdate({ userId, year, month },
    { $set: { totalBudget, categoryBudgets } }, { upsert: true, runValidators: true, returnDocument: 'after' });
  res.json(result);
});

function goalData(body) {
  return {
    goalName: clean(body.goalName, 50, 'goal name'),
    targetAmount: rupees(body.targetAmount),
    monthlyContribution: rupees(body.monthlyContribution ?? 0, true),
    deadline: body.deadline ? parseDay(body.deadline) : null
  };
}
api.post('/goals', async (req, res) => {
  res.status(201).json(await SavingsGoal.create({ userId: req.userId, ...goalData(req.body) }));
});
api.put('/goals/:id', async (req, res) => {
  const data = goalData(req.body);
  const result = await SavingsGoal.findOneAndUpdate({ ...target(req), currentAmount: { $lte: data.targetAmount } },
    { $set: data }, { runValidators: true, returnDocument: 'after' });
  check(result, 'Check the goal and make sure its target covers existing contributions.', 409);
  res.json(result);
});
api.delete('/goals/:id', async (req, res) => {
  const result = await SavingsGoal.findOneAndDelete({ ...target(req), currentAmount: 0 });
  check(result, 'Only empty goals can be deleted. Undo recorded contributions first.', 409);
  res.json({ ok: true });
});
api.post('/goals/:id/contributions', async (req, res) => {
  const data = payment(req.body);
  const result = await mongoose.connection.transaction(async session => {
    // This condition is evaluated on the current document even if requests arrive together.
    const goal = await SavingsGoal.findOneAndUpdate({
      ...target(req), $expr: { $lte: [{ $add: ['$currentAmount', data.amount] }, '$targetAmount'] }
    }, { $inc: { currentAmount: data.amount } }, { session, returnDocument: 'after' });
    check(goal, 'Check the goal and the amount still needed.', 409);
    const tx = new Transaction({ ...data, userId: req.userId, goalId: goal._id, type: 'saving',
      description: goal.goalName + ' contribution' });
    await tx.save({ session });
    return tx;
  });
  res.status(201).json(result);
});
export default api;
