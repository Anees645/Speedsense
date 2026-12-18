import mongoose from 'mongoose';
import { Budget, Transaction, Category, SavingsGoal, RecurringBill, WishlistItem, Scenario, Challenge } from './models.js';
import { challengeData } from './challenges.js';
import { savePlan } from './scenarios.js';
import { check, parseDay, today } from './validation.js';

// Relative dates keep the demo useful even when the semester changes.
export async function loadExample(userId) {
  const now = parseDay(today());
  return mongoose.connection.transaction(async session => {
    for (const model of [Transaction, Budget, SavingsGoal, RecurringBill, WishlistItem, Scenario, Challenge]) {
      check(!await model.exists({ userId }).session(session),
        'Sample data is available only in an empty account.', 409);
    }
    const categories = await Category.find({ userId, isDefault: true }).sort({ _id: 1 }).session(session);
    check(categories.length === 8, 'Starter categories are missing.', 409);
    await Category.updateMany({ userId, categoryName:{ $in:['Entertainment','Shopping'] } },
      { $set:{isOptional:true} }, {session});
    const [laptop, trip] = await SavingsGoal.create([
      { userId, goalName: 'New laptop', targetAmount: 120000, currentAmount: 32000, monthlyContribution: 8000 },
      { userId, goalName: 'Northern areas trip', targetAmount: 45000, currentAmount: 12000, monthlyContribution: 3000 }
    ], { session, ordered: true });
    const entries = [];
    const budgets = [];
    const purchases = [
      [0, 'Lunch on campus', 450, 'Campus café'], [1, 'Ride to university', 380, 'inDrive'],
      [0, 'Evening chai', 120, 'Tea Corner'], [0, 'Weekly groceries', 2100, 'Imtiaz'],
      [2, 'Stationery', 630, 'Student Store'], [1, 'Bus fare', 100, 'People’s Bus'],
      [4, 'Movie night', 850, 'Cinema'], [0, 'Dinner with friends', 1350, 'Food Street'],
      [1, 'Fuel refill', 1800, 'PSO'], [0, 'Coffee & a sandwich', 580, 'Café'],
      [2, 'Household supplies', 950, 'Carrefour'], [0, 'Afternoon snack', 180, 'Bakery']
    ];
    for (let offset = -4; offset <= 0; offset++) {
      const date = day => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, day));
      const days = offset === 0 ? now.getUTCDate() :
        new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset + 1, 0)).getUTCDate();
      const add = (day, type, description, amount, extra = {}) => {
        if (day <= days) entries.push({ userId, transactionDate: date(day), type, description, amount,
          paymentMethod: 'Bank transfer', ...extra });
      };
      const buy = (day, index, description, amount, merchant, paymentMethod = 'Card') =>
        add(day, 'expense', description, amount, { categoryId: categories[index]._id, merchant, paymentMethod });
      add(1, 'income', 'Monthly allowance', 48000);
      add(12, 'income', 'Freelance design', 12000 + offset * 500);
      buy(2, 3, 'Internet bill', 2950, 'Home internet', 'Easypaisa');
      buy(6, 5, 'Course materials', 1450, 'Bookshop');
      buy(10, 4, 'Music subscription', 349, 'Spotify');
      buy(18, 3, 'Mobile package', 950, 'Jazz', 'JazzCash');
      buy(22, 6, 'Pharmacy', 760, 'Pharmacy');
      if (offset === 0) buy(9, 2, 'Wireless headphones', 4650, 'Electronics store');
      if (offset < 0) {
        for (const [goal, amount] of [[laptop, 8000], [trip, 3000]]) {
          add(24, 'saving', goal.goalName + ' contribution', amount, { goalId: goal._id });
        }
      }
      for (let day = 1; day <= days; day++) {
        const n = day + (offset + 4) * 7;
        const [index, name, base, merchant] = purchases[(n + Math.floor(day / 5)) % purchases.length];
        const amount = Math.round(base * (0.85 + ((n * 17) % 31) / 100) / 5) * 5;
        buy(day, index, name, amount, merchant, ['Card', 'Cash', 'Easypaisa'][n % 3]);
        if (day % 3 === 1) buy(day, 0, 'Chai & biscuits', 150, 'Tea Corner', 'Cash');
        if (day % 4 === 2) buy(day, 1, 'Ride home', 420 + n % 5 * 30, 'inDrive', 'Cash');
      }
      budgets.push({ userId, year: date(1).getUTCFullYear(), month: date(1).getUTCMonth() + 1,
        totalBudget: 42000, categoryBudgets: [15000, 8500, 6000, 4500, 3000, 2500, 1500].map(
          (limit, i) => ({ categoryId: categories[i]._id, limit })) });
    }
    await Budget.insertMany(budgets, { session, ordered: true });
    // Link existing example expenses instead of creating a second set of payments.
    const bills = [];
    for (const name of ['Internet bill', 'Music subscription', 'Mobile package']) {
      const matches = entries.filter(e => e.description === name);
      const first = matches[0];
      const bill = new RecurringBill({ userId, billName:name, frequency:'monthly',
        categoryId:first.categoryId, firstDueDate:first.transactionDate, amount:first.amount,
        isSubscription:name !== 'Mobile package' });
      for (const tx of matches) {
        tx._id = new mongoose.Types.ObjectId();
        tx.billId = bill._id;
        tx.billDueDate = tx.transactionDate;
        bill.paymentHistory.push({ transactionId:tx._id, status:'paid', amount:tx.amount,
          name:bill.billName, categoryId:bill.categoryId,
          dueDate:tx.transactionDate, recordedOn:tx.transactionDate });
      }
      bills.push(bill);
    }
    bills.push({ userId, billName:'Campus bus pass', amount:1800, categoryId:categories[1]._id,
      frequency:'monthly', firstDueDate:new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 25)) });
    await RecurringBill.insertMany(bills, {session,ordered:true});
    await WishlistItem.insertMany([
      {userId, categoryId:categories[2]._id, productName:'Mechanical keyboard', estimatedPrice:8500, priority:'Medium'},
      {userId, categoryId:categories[5]._id, productName:'Database textbook', estimatedPrice:2200, priority:'High'},
      {userId, categoryId:categories[2]._id, productName:'Tablet', estimatedPrice:42000, priority:'Low'}
    ], {session,ordered:true});
    await Transaction.insertMany(entries, { session, ordered: true });
    const startMonth = offset=>new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()+offset,1)).toISOString().slice(0,7);
    const examples = [
      { challengeType:'savings', month:startMonth(-1), targetValue:10000 },
      { challengeType:'budget', month:startMonth(-3) },
      { challengeType:'category', month:startMonth(0), targetValue:15000, categoryId:String(categories[0]._id) },
      { challengeType:'small', month:startMonth(0), targetValue:20 },
      { challengeType:'savings', month:startMonth(0), targetValue:10000 }
    ];
    await Challenge.insertMany(examples.map(e=>challengeData(userId,e)),{session,ordered:true});
    for (const offset of [-1,0]) {
      const month=new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth()+offset,1)).toISOString().slice(0,7);
      for (const [scenarioName,rate] of [['Small changes',10],['Travel fund',25]]) {
        await savePlan(userId,{ scenarioName, month, goalId:String(trip._id) },session,
          row=>row._id.equals(categories[3]._id) ? 0 : rate);
      }
    }
  });
}
