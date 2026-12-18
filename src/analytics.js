import { Transaction, Budget, SavingsGoal, Category, RecurringBill, paymentMethods, User, WishlistItem, Scenario } from './models.js';
import { billSummary } from './bills.js';
import { challengeProgress } from './challenges.js';
import { SMALL_LIMIT } from './rules.js';
import { period, today } from './validation.js';


export function forecast(spent, count, p) {
  if (!p.current || p.elapsed < 5 || count < 5) return null;
  return Math.round(spent * p.days / p.elapsed);
}
export function unusualAmount(amount, history) {
  if (!history || history.count < 5) return false;
  return amount > Math.max(2 * history.mean, history.mean + 2 * history.sd);
}

export function analysisPipeline(userId, p) {
  const expense = { type: 'expense', transactionDate: { $gte: p.start, $lt: p.next } };
  const byCategory = { _id: '$categoryId', total: { $sum: '$amount' }, count: { $sum: 1 } };
  return [
    { $match: { userId, transactionDate: { $gte: p.baseline, $lt: p.next } } },
    { $facet: {
      totals: [
        { $match: { transactionDate: { $gte: p.start } } },
        { $group: { _id: '$type', total: { $sum: '$amount' }, count: { $sum: 1 } } }
      ],
      categories: [
        { $match: expense }, { $group: byCategory },
        { $lookup: { from: 'categories', localField: '_id', foreignField: '_id', as: 'category' } },
        { $project: { total: 1, count: 1, name: { $first: '$category.categoryName' } } },
        { $sort: { total: -1, _id: 1 } }
      ],
      prior: [
        { $match: { type: 'expense', transactionDate: { $gte: p.previous, $lt: p.previousEnd } } },
        { $group: byCategory }
      ],
      daily: [
        { $match: { type: 'expense', transactionDate: { $gte: p.previous } } },
        { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$transactionDate' } },
          amount: { $sum: '$amount' } } },
        { $setWindowFields:{
          partitionBy:{ $substrBytes:['$_id',0,7] }, sortBy:{ _id:1 },
          output:{ running:{ $sum:'$amount', window:{documents:['unbounded','current']} } }
        } },
        { $sort: { _id: 1 } }
      ],
      merchants: [
        { $match: { ...expense, merchant:{ $type:'string', $ne:'' } } },
        { $group: { _id:{ $toLower:'$merchant' }, name:{ $first:'$merchant' },
          total:{ $sum:'$amount' }, count:{ $sum:1 } } },
        { $sort: { count:-1, total:-1, _id:1 } }, { $limit:5 }
      ],
      methods: [
        { $match:expense },
        { $group:{ _id:'$paymentMethod', total:{ $sum:'$amount' }, count:{ $sum:1 } } },
        { $sort:{total:-1} }
      ],
      ranges: [
        { $match:expense },
        { $bucket:{ groupBy:'$amount', boundaries:[0,301,1001,5001,1000000001],
          output:{ count:{ $sum:1 }, total:{ $sum:'$amount' } } } }
      ],
      repeats: [
        { $match:expense },
        { $group: { _id:{category:'$categoryId',label:{ $toLower:'$description' } },
          description:{ $first:'$description' }, count:{ $sum:1 }, total:{ $sum:'$amount' } } },
        { $match:{ count:{ $gte:2 } } }, { $sort:{count:-1,total:-1} }
      ],
      small: [
        { $match: { ...expense, amount: { $lte: SMALL_LIMIT } } },
        { $group: byCategory }, { $sort: { count: -1, total: -1 } }
      ],
      history: [
        { $match: { type: 'expense', transactionDate: { $lt: p.start } } },
        { $group: { _id: '$categoryId', mean: { $avg: '$amount' },
          sd: { $stdDevPop: '$amount' }, count: { $sum: 1 } } }
      ],
      weekdays: [
        { $match: expense },
        { $group: { _id: { $dayOfWeek: '$transactionDate' }, total: { $sum: '$amount' } } },
        { $sort: { total: -1 } }
      ]
    } }
  ];
}

export async function overview(userId, key) {
  const now = today();
  const p = period(key, now);
  const [output, categories, budget, goals, bills, wishlist, account, scenarios, challenges, transactions] = await Promise.all([
    Transaction.aggregate(analysisPipeline(userId, p)),
    Category.find({ userId }).sort({ _id: 1 }).lean(),
    Budget.findOne({ userId, month: p.month, year: p.year }).lean(),
    SavingsGoal.find({ userId }).sort({ createdAt: -1 }).lean(),
    RecurringBill.find({ userId }).sort({ isActive:-1, firstDueDate:1 }).lean(),
    WishlistItem.find({ userId }).sort({status:1,createdAt:-1}).lean(),
    User.findById(userId).select('dailyMinimum').lean(),
    Scenario.find({userId,baselineMonth:p.start}).sort({createdAt:-1,_id:-1}).lean(),
    challengeProgress(userId,now),
    Transaction.find({ userId, transactionDate: { $gte: p.start, $lt: p.next } })
      .sort({ transactionDate: -1, _id: -1 }).lean()
  ]);
  const a = output[0];
  const totals = Object.fromEntries(a.totals.map(t => [t._id, t]));
  const spent = totals.expense?.total || 0;
  const byId = rows => new Map(rows.map(r => [String(r._id), r]));
  const baseline = byId(a.history);
  const previous = byId(a.prior);
  const breakdown = a.categories.map(c => ({ ...c, previous: previous.get(String(c._id))?.total || 0 }));
  const unusual = transactions.filter(t => t.type === 'expense' &&
    unusualAmount(t.amount, baseline.get(String(t.categoryId)))).map(t => ({
      id: t._id, mean: Math.round(baseline.get(String(t.categoryId)).mean)
    }));
  const daily = Object.fromEntries(a.daily.map(d => [d._id, d]));
  function series(date, n, running = false) {
    let prior=0;
    return Array.from({ length:n }, (_,i) => {
      const day=daily[date.toISOString().slice(0,8) + String(i+1).padStart(2,'0')];
      if (day) prior=day.running;
      return running ? prior : day?.amount || 0;
    });
  }
  const optional=new Set(categories.filter(c=>c.isOptional).map(c=>String(c._id)));
  const week = { weekend:{days:0,total:0}, weekday:{days:0,total:0} };
  for (let day=1;day<=p.elapsed;day++) {
    const n=new Date(Date.UTC(p.year,p.month-1,day)).getUTCDay();
    week[n===0 || n===6?'weekend':'weekday'].days++;
  }
  for (const w of a.weekdays) week[w._id===1 || w._id===7?'weekend':'weekday'].total+=w.total;
  const canLoadSample = !goals.length && !bills.length && !wishlist.length && !challenges.length && !budget && !transactions.length &&
    !await Transaction.exists({ userId }) && !await Budget.exists({ userId }) && !await Scenario.exists({userId});
  return {
    today: now, month: key, days: p.days, elapsed: p.elapsed, current: p.current, canLoadSample,
    categories, budget, goals, transactions, paymentMethods, bills:billSummary(bills,now),
    wishlist, scenarios, challenges, dailyMinimum:account.dailyMinimum ?? 500,
    stats: {
      spent, income: totals.income?.total || 0, saved: totals.saving?.total || 0,
      count: totals.expense?.count || 0, prior: a.prior.reduce((s, c) => s + c.total, 0),
      breakdown, priorCategories: a.prior, daily: series(p.start, p.elapsed), lastDaily: series(p.previous, p.priorDays),
      running:series(p.start,p.elapsed,true), lastRunning:series(p.previous,p.priorDays,true),
      merchants:a.merchants, methods:a.methods, ranges:a.ranges, week,
      repeats:a.repeats.filter(row=>optional.has(String(row._id.category))).slice(0,5),
      small: a.small, smallLimit: SMALL_LIMIT, weekdays: a.weekdays, unusual,
      forecast: forecast(spent, totals.expense?.count || 0, p)
    }
  };
}
