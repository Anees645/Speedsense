// Run inside mongosh with load("database/demo-queries.js") from the project folder.
// These examples only read data. The default account is the fictional local demo user.
// For an Atlas demonstration, change the example email to your separate sample account.
{
  const store = db.getSiblingDB('spendsense');
  const email = 'demo@example.test';
  const account = store.users.findOne({ email }, { _id: 1 });
  if (!account) throw new Error('Sample account missing. Check the connection or change the sample email.');
  const userId = account._id;
  const recent = store.transactions.find({userId,type:'expense'}).sort({transactionDate:-1}).limit(1).toArray()[0];
  if (!recent) throw new Error('Record an expense or load the sample data first.');
  const date = recent.transactionDate;
  const year = date.getUTCFullYear(), month = date.getUTCMonth() + 1;
  const range = { $gte:new Date(Date.UTC(year,month-1,1)), $lt:new Date(Date.UTC(year,month,1)) };
  const filter = {userId, type:'expense', transactionDate:range};

  print('\n1. Collections in spendsense');
  printjson(store.getCollectionNames().sort());

  print('\n2. Transaction indexes and server-side validation');
  printjson(store.transactions.getIndexes().map(i => i.key));
  printjson(store.getCollectionInfos({name:'transactions'})[0].options.validator);

  print('\n3. Expense totals for the most recent month with expenses');
  printjson(store.transactions.aggregate([
    { $match:filter },
    { $group:{ _id:'$categoryId', amount:{$sum:'$amount'}, purchases:{$sum:1} } },
    { $lookup:{ from:'categories', localField:'_id', foreignField:'_id', as:'category' } },
    { $unwind:'$category' },
    { $project:{ _id:0, category:'$category.categoryName', amount:1, purchases:1 } },
    { $sort:{ amount:-1 } }
  ]).toArray());

  print('\n4. Small purchases and total expenses in a single aggregation');
  printjson(store.transactions.aggregate([
    { $match:filter },
    { $facet:{
      all:[{ $group:{ _id:null, amount:{$sum:'$amount'}, count:{$sum:1} } }],
      small:[{ $match:{amount:{$lte:300}} },{ $group:{ _id:null, amount:{$sum:'$amount'}, count:{$sum:1} } }]
    } }
  ]).toArray());

  print('\n5. Monthly limits embedded in one budget document');
  printjson(store.budgets.findOne({userId,month,year},{_id:0,totalBudget:1,categoryBudgets:1}));

  print('\n6. Goal totals reconstructed from the contribution ledger');
  printjson(store.savingsGoals.aggregate([
    { $match:{userId} },
    { $lookup:{ from:'transactions',localField:'_id',foreignField:'goalId',as:'ledger' } },
    { $project:{ _id:0, goalName:1, currentAmount:1, fromLedger:{$sum:'$ledger.amount'} } }
  ]).toArray());

  print('\n7. Winning plan and execution counts for the newest ten entries');
  const plan = store.transactions.find({userId,transactionDate:range})
    .sort({transactionDate:-1,_id:-1}).limit(10).explain('executionStats');
  printjson({ winningPlan:plan.queryPlanner.winningPlan, returned:plan.executionStats.nReturned,
    keysExamined:plan.executionStats.totalKeysExamined, documentsExamined:plan.executionStats.totalDocsExamined });

  print('\n8. Check that a paid bill has one matching expense');
  printjson(store.recurringBills.aggregate([
    {$match:{userId}}, {$unwind:'$paymentHistory'}, {$match:{'paymentHistory.status':'paid'}},
    {$lookup:{from:'transactions',localField:'paymentHistory.transactionId',foreignField:'_id',as:'payments'}},
    {$project:{_id:0, bill:'$paymentHistory.name', due:'$paymentHistory.dueDate',
      recorded:'$paymentHistory.amount', matches:{$size:'$payments'}, fromLedger:{$sum:'$payments.amount'}}},
    {$sort:{due:-1}}, {$limit:5}
  ]).toArray());

  print('\n9. Wishlist by priority and purchase status');
  printjson(store.wishlist.aggregate([
    {$match:{userId}},
    {$group:{_id:{status:'$status',priority:'$priority'},items:{$sum:1},total:{$sum:'$estimatedPrice'}}},
    {$sort:{'_id.status':1,total:-1}}
  ]).toArray());

  print('\n10. Compare saved scenarios for the same month');
  printjson(store.scenarios.aggregate([
    {$match:{userId,baselineMonth:range.$gte}},
    {$project:{_id:0,scenarioName:1,originalExpenses:1,projectedExpenses:1,projectedSavings:1,
      ifRepeated12Times:{$multiply:['$projectedSavings',12]},monthsBefore:1,monthsAfter:1}},
    {$sort:{projectedSavings:-1}}
  ]).toArray());

  print('\n11. Recalculate savings challenges from contribution transactions');
  printjson(store.challenges.aggregate([
    {$match:{userId,challengeType:'savings'}},
    {$lookup:{from:'transactions',let:{start:'$startDate',end:'$endDate'},pipeline:[
      {$match:{userId,type:'saving',$expr:{$and:[
        {$gte:['$transactionDate','$$start']},{$lte:['$transactionDate','$$end']}
      ]}}}, {$group:{_id:null,total:{$sum:'$amount'}}}
    ],as:'savings'}},
    {$set:{fromLedger:{$sum:'$savings.total'}}},
    {$project:{_id:0,startDate:1,achievementBadge:1,targetValue:1,fromLedger:1,
      earned:{$gte:['$fromLedger','$targetValue']}}}, {$sort:{startDate:-1}}
  ]).toArray());

  print('\n12. Cumulative expense totals on the five latest spending days');
  printjson(store.transactions.aggregate([
    {$match:filter}, {$group:{_id:'$transactionDate',daily:{$sum:'$amount'}}},
    {$setWindowFields:{sortBy:{_id:1},output:{cumulative:{$sum:'$daily',window:{documents:['unbounded','current']}}}}},
    {$sort:{_id:-1}}, {$limit:5}
  ]).toArray());

  print('\n13. Expense amounts grouped by price range, inclusive lower bounds');
  printjson(store.transactions.aggregate([
    {$match:filter},
    {$bucket:{groupBy:'$amount',boundaries:[0,301,1001,5001,1000000001],
      output:{purchases:{$sum:1},amount:{$sum:'$amount'}}}}
  ]).toArray());
}
