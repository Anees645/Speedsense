import mongoose from 'mongoose';

const { Schema, model } = mongoose;
const ref = (name, required = true) => ({ type: Schema.Types.ObjectId, ref: name, required });
const text = (maxlength, required = false) => ({ type: String, trim: true, maxlength, required });
// Whole Pakistani rupees. Keep every stored amount an exact integer.
const money = (min = 0) => ({
  type: Number, min, max: 1_000_000_000, required: true, validate: Number.isSafeInteger
});
const options = { timestamps: true, versionKey: false };

const userSchema = new Schema({
  fullName: text(60, true),
  email: { ...text(160, true), lowercase: true, unique: true },
  passwordHash: { type: String, required: true, select: false },
  dailyMinimum: { ...money(), default: 500 },
  currency: { type: String, default: 'PKR', enum: ['PKR'] }
}, options);

// Each person owns a small set of starter categories and any categories they add.
const categorySchema = new Schema({
  userId: ref('User'),
  categoryName: text(32, true),
  icon: text(32, true),
  color: { ...text(7, true), match: /^#[0-9a-f]{6}$/i },
  isDefault: { type: Boolean, default: false },
  isOptional: { type:Boolean, default:false }
}, options);
categorySchema.index({ userId: 1, categoryName: 1 }, {
  unique: true, collation: { locale: 'en', strength: 2 }
});

export const paymentMethods = ['Cash', 'Card', 'Bank transfer', 'Easypaisa', 'JazzCash'];
const transactionSchema = new Schema({
  userId: ref('User'),
  type: { type: String, enum: ['expense', 'income', 'saving'], required: true },
  amount: money(1),
  transactionDate: { type: Date, required: true },
  categoryId: { ...ref('Category', false), required() { return this.type === 'expense'; } },
  goalId: { ...ref('SavingsGoal', false), required() { return this.type === 'saving'; } },
  billId: ref('RecurringBill', false),
  billDueDate: Date,
  wishlistId: ref('WishlistItem', false),
  description: text(90, true),
  merchant: text(60),
  paymentMethod: { type: String, enum: paymentMethods, required: true },
  tags: { type: [text(24)], validate: a => a.length <= 6 }
}, options);
transactionSchema.index({ userId: 1, transactionDate: -1, _id: -1 });
transactionSchema.index({ userId: 1, type: 1, categoryId: 1, transactionDate: -1 });
transactionSchema.index({ userId: 1, billId: 1, billDueDate: 1 },
  { unique: true, partialFilterExpression: { billId: { $type: 'objectId' } } });
transactionSchema.index({ userId:1, wishlistId:1 },
  { unique:true, partialFilterExpression:{ wishlistId:{ $type:'objectId' } } });
// Apply a second line of validation inside MongoDB when this collection is first created.
// It also checks writes made directly through Compass or mongosh.
transactionSchema.set('collectionOptions', {
  validator: { $jsonSchema: {
    bsonType: 'object',
    required: ['userId', 'type', 'amount', 'transactionDate', 'description', 'paymentMethod'],
    properties: {
      userId: { bsonType: 'objectId' },
      type: { enum: ['expense', 'income', 'saving'] },
      amount: { bsonType: ['int', 'long', 'double', 'decimal'], minimum: 1, maximum: 1000000000, multipleOf: 1 },
      transactionDate: { bsonType: 'date' },
      description: { bsonType: 'string', minLength: 1, maxLength: 90 },
      paymentMethod: { enum: paymentMethods }
    },
    oneOf: [
      { properties: { type: { enum: ['expense'] }, categoryId: { bsonType: 'objectId' } }, required: ['categoryId'] },
      { properties: { type: { enum: ['saving'] }, goalId: { bsonType: 'objectId' } }, required: ['goalId'] },
      { properties: { type: { enum: ['income'] } } }
    ]
  } }
});

// A month's limits are small, bounded and always read together.
const categoryLimit = new Schema({ categoryId: ref('Category'), limit: money(1) }, { _id: false });
const budgetSchema = new Schema({
  userId: ref('User'),
  month: { type: Number, required: true, min: 1, max: 12 },
  year: { type: Number, required: true, min: 2000, max: 2100 },
  totalBudget: money(1),
  categoryBudgets: {
    type: [categoryLimit],
    validate: a => a.length <= 40 && new Set(a.map(b => String(b.categoryId))).size === a.length
  }
}, options);
budgetSchema.index({ userId: 1, year: 1, month: 1 }, { unique: true });

const goalSchema = new Schema({
  userId: ref('User'),
  goalName: text(50, true),
  targetAmount: money(1),
  currentAmount: { ...money(), default: 0 },
  monthlyContribution: { ...money(), default: 0 },
  deadline: Date
}, options);
goalSchema.index({ userId: 1, createdAt: -1 });

const billEvent = new Schema({
  name: text(60), categoryId: ref('Category', false),
  dueDate: { type: Date, required: true },
  status: { type: String, enum: ['paid','skipped'], required: true },
  recordedOn: { type: Date, required: true },
  amount: money(),
  transactionId: { ...ref('Transaction', false), required() { return this.status === 'paid'; } }
}, { _id: false });
const billSchema = new Schema({
  userId: ref('User'), categoryId: ref('Category'), billName: text(60, true), amount: money(1),
  frequency: { type: String, enum: ['monthly','quarterly','yearly'], required: true },
  firstDueDate: { type: Date, required: true },
  isSubscription: { type: Boolean, default: false },
  isActive: { type: Boolean, default: true }, stopBefore: Date,
  paymentHistory: [billEvent]
}, options);
billSchema.index({ userId: 1, isActive: 1, firstDueDate: 1 });

const wishSchema = new Schema({
  userId:ref('User'), categoryId:ref('Category'), productName:text(60,true),
  estimatedPrice:money(1), priority:{ type:String, enum:['High','Medium','Low'], default:'Medium' },
  desiredPurchaseDate:Date, status:{ type:String, enum:['planned','purchased'], default:'planned' },
  transactionId:ref('Transaction',false), purchasedOn:Date
}, options);
wishSchema.index({ userId:1, status:1, createdAt:-1 });

const totalPKR = { type:Number, min:0, required:true, validate:Number.isSafeInteger };
const adjustment = new Schema({
  categoryId:ref('Category'), original:totalPKR, projected:totalPKR,
  percent:{type:Number,min:0,max:100,required:true,validate:Number.isInteger}
}, {_id:false});
const scenarioSchema = new Schema({
  userId:ref('User'), scenarioName:text(50,true), baselineMonth:{type:Date,required:true},
  through:{type:Date,required:true}, categoryAdjustments:[adjustment],
  originalExpenses:totalPKR, projectedExpenses:totalPKR, projectedSavings:totalPKR,
  linkedGoalId:ref('SavingsGoal',false), goalName:text(50),
  monthsBefore:Number, monthsAfter:Number
}, options);
scenarioSchema.index({userId:1,baselineMonth:1,createdAt:-1});
scenarioSchema.index({userId:1,baselineMonth:1,scenarioName:1},
  {unique:true,collation:{locale:'en',strength:2}});

const challengeSchema = new Schema({
  userId:ref('User'), challengeName:text(60,true),
  challengeType:{type:String,enum:['noSpend','category','savings','budget','small'],required:true},
  targetValue:money(1), categoryId:ref('Category',false),
  startDate:{type:Date,required:true}, endDate:{type:Date,required:true},
  achievementBadge:text(50,true)
}, options);
challengeSchema.index({userId:1,startDate:-1,challengeType:1,categoryId:1},{unique:true});

export const User = model('User', userSchema, 'users');
export const Category = model('Category', categorySchema, 'categories');
export const Transaction = model('Transaction', transactionSchema, 'transactions');
export const Budget = model('Budget', budgetSchema, 'budgets');
export const SavingsGoal = model('SavingsGoal', goalSchema, 'savingsGoals');
export const RecurringBill = model('RecurringBill', billSchema, 'recurringBills');
export const WishlistItem = model('WishlistItem', wishSchema, 'wishlist');
export const Scenario = model('Scenario', scenarioSchema, 'scenarios');
export const Challenge = model('Challenge',challengeSchema,'challenges');
export const models = [User, Category, Transaction, Budget, SavingsGoal, RecurringBill, WishlistItem, Scenario, Challenge];
