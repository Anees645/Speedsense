import { Router } from 'express';
import mongoose from 'mongoose';
import { User, WishlistItem, Category, Transaction, paymentMethods } from './models.js';
import { check, clean, objectId, parseDay, rupees, today } from './validation.js';

export const wishlistApi = Router();
const planned = req => ({ _id:objectId(req.params.id), userId:req.userId, status:'planned' });

async function details(req) {
  const b = req.body, categoryId = objectId(b.categoryId);
  check(await Category.exists({ _id:categoryId, userId:req.userId }), 'Choose your own category.');
  check(['High','Medium','Low'].includes(b.priority),'Choose a priority.');
  return { productName:clean(b.productName,60,'item name'), categoryId, priority:b.priority,
    estimatedPrice:rupees(b.estimatedPrice), desiredPurchaseDate:b.desiredPurchaseDate ? parseDay(b.desiredPurchaseDate) : null };
}
wishlistApi.put('/minimum',async (req,res) => {
  const dailyMinimum = rupees(req.body.dailyMinimum,true);
  await User.updateOne({ _id:req.userId }, { $set:{ dailyMinimum } }, {runValidators:true});
  res.json({ dailyMinimum });
});
wishlistApi.post('/',async (req,res) => {
  res.status(201).json(await WishlistItem.create({ userId:req.userId, ...await details(req) }));
});
wishlistApi.put('/:id',async (req,res) => {
  const item = await WishlistItem.findOneAndUpdate(planned(req),{ $set:await details(req) },
    { returnDocument:'after', runValidators:true });
  check(item,'Planned item not found.',404);
  res.json(item);
});
wishlistApi.delete('/:id',async (req,res) => {
  check(await WishlistItem.findOneAndDelete(planned(req)),'Planned item not found.',404);
  res.json({ok:true});
});
wishlistApi.post('/:id/purchase',async (req,res) => {
  const {paymentMethod,amount} = req.body;
  check(paymentMethods.includes(paymentMethod),'Choose a payment method.');
  const purchasedOn = parseDay(today());
  const item = await mongoose.connection.transaction(async session => {
    const transactionId = new mongoose.Types.ObjectId();
    const purchased = await WishlistItem.findOneAndUpdate({ ...planned(req), estimatedPrice:rupees(amount) },
      { $set:{status:'purchased',purchasedOn,transactionId} }, { session, returnDocument:'after' });
    check(purchased,'The item or price has changed. Refresh your wishlist.',409);
    await new Transaction({ _id:transactionId, userId:req.userId, type:'expense', amount,
      transactionDate:purchasedOn, paymentMethod, categoryId:purchased.categoryId, wishlistId:purchased._id,
      description:purchased.productName, tags:['wishlist'] }).save({session});
    return purchased;
  });
  res.status(201).json(item);
});
export async function reversePurchase(tx,session) {
  const updated = await WishlistItem.updateOne({ _id:tx.wishlistId, userId:tx.userId, transactionId:tx._id },
    { $set:{status:'planned'}, $unset:{transactionId:1,purchasedOn:1} }, {session});
  check(updated.modifiedCount,'The linked purchase could not be reversed.',409);
}
