import mongoose from 'mongoose';
import { Router } from 'express';
import { Scenario, SavingsGoal, Transaction } from './models.js';
import { check, clean, objectId, period, today } from './validation.js';

export const scenarioApi=Router();

export async function savePlan(userId, input, session, sampleCut) {
  const now=today(), p=period(input.month,now);
  check(p.elapsed>0,'Choose a current or past month.');
  const baseline=await Transaction.aggregate([
    { $match:{ userId, type:'expense', transactionDate:{ $gte:p.start, $lt:p.next } } },
    { $group:{ _id:'$categoryId', original:{ $sum:'$amount' } } },
    { $sort:{original:-1,_id:1} }
  ]).session(session);
  check(baseline.length,'Record expenses before saving a plan.');
  const cuts=sampleCut ? baseline.map(row=>({categoryId:String(row._id), original:row.original, percent:sampleCut(row)})) :
    input.cuts;
  check(Array.isArray(cuts) && cuts.length===baseline.length,'Spending changed. Refresh before saving.',409);
  const categoryAdjustments=baseline.map(({ _id, original })=>{
    const row=cuts.find(c=>c?.categoryId===String(_id));
    check(row && row.original===original,'Spending changed. Refresh before saving.',409);
    const percent=row.percent;
    check(Number.isInteger(percent) && percent>=0 && percent<=100 && percent%5===0,
      'Choose percentages from 0 to 100 in steps of five.');
    return {categoryId:_id,original,percent,projected:original-Math.round(original*percent/100)};
  });
  const originalExpenses=categoryAdjustments.reduce((sum,c)=>sum+c.original,0);
  const projectedExpenses=categoryAdjustments.reduce((sum,c)=>sum+c.projected,0);
  const projectedSavings=originalExpenses-projectedExpenses;
  const plan = new Scenario({
    userId, scenarioName:clean(input.scenarioName,50,'scenario name'), baselineMonth:p.start,
    through:new Date(Date.UTC(p.year,p.month-1,p.elapsed)), categoryAdjustments, originalExpenses,
    projectedExpenses, projectedSavings
  });
  if (input.goalId) {
    const g=await SavingsGoal.findOne({_id:objectId(input.goalId),userId}).session(session);
    check(g && g.currentAmount<g.targetAmount,'Select an active savings goal.',409);
    const left=g.targetAmount-g.currentAmount;
    const months=rate=>rate ? Math.ceil(left/rate) : null;
    plan.linkedGoalId=g._id;
    plan.goalName=g.goalName;
    plan.monthsBefore=months(g.monthlyContribution);
    plan.monthsAfter=months(g.monthlyContribution+projectedSavings);
  }
  return plan.save({session});
}
scenarioApi.post('/',async (req,res)=>{
  const plan=await mongoose.connection.transaction(session=>savePlan(req.userId,req.body,session));
  res.status(201).json(plan);
});
scenarioApi.delete('/:id',async(req,res)=>{
  const removed=await Scenario.findOneAndDelete({_id:objectId(req.params.id),userId:req.userId});
  check(removed,'Scenario not found.',404);
  res.json({ok:true});
});
