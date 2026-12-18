import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { rateLimit } from 'express-rate-limit';
import { User, Category } from './models.js';
import { check, clean, AppError, today } from './validation.js';

export const starters = [
  ['Food & dining', 'utensils', '#7354e8'],
  ['Transport', 'car-front', '#38ad99'],
  ['Shopping', 'shopping-bag', '#f3a257'],
  ['Bills', 'receipt-text', '#5788e7'],
  ['Entertainment', 'popcorn', '#e278a4'],
  ['Education', 'graduation-cap', '#9e79c9'],
  ['Health', 'heart-pulse', '#e16d66'],
  ['Other', 'shapes', '#8a95ad']
];

export async function createAccount(fullName, email, password = randomBytes(24).toString('hex')) {
  const passwordHash = await bcrypt.hash(password, 11);
  return mongoose.connection.transaction(async session => {
    const user = new User({ fullName, email, passwordHash });
    await user.save({ session });
    await Category.insertMany(starters.map(([categoryName, icon, color]) =>
      ({ userId: user._id, categoryName, icon, color, isDefault: true })), { session, ordered: true });
    return user;
  });
}

const profile = user => ({ fullName: user.fullName, email: user.email, currency: user.currency });
const cookie = { httpOnly: true, sameSite: 'strict', path: '/' };

export function installAccounts(app, { secret, demoUser }) {
  const guard = rateLimit({ windowMs: 15 * 60 * 1000, limit: 40, standardHeaders: true,
    legacyHeaders: false, message: { error: 'Too many attempts. Try again in 15 minutes.' } });
  const info = { demo: !!demoUser };
  function signIn(res, user) {
    const token = jwt.sign({ sub: String(user._id) }, secret, { expiresIn: '8h', algorithm: 'HS256' });
    res.cookie('ss_session', token, { ...cookie, maxAge: 8 * 3600000 });
    res.json({ ...info, user: profile(user), today: today() });
  }
  async function getUser(req) {
    const token = req.headers.cookie?.split(/;\s*/).find(s => s.startsWith('ss_session='))?.slice(11);
    if (!token) return null;
    let payload;
    try { payload = jwt.verify(token, secret, { algorithms: ['HS256'] }); }
    catch { return null; }
    return User.findById(payload.sub).lean();
  }
  app.get('/api/session', async (req, res) => {
    const user = await getUser(req);
    res.json({ ...info, user: user ? profile(user) : null, today: today() });
  });
  app.post('/api/logout', (req, res) => res.clearCookie('ss_session', cookie).json({ ok: true }));
  if (demoUser) app.post('/api/demo', (req, res) => signIn(res, demoUser));

  app.post(['/api/login', '/api/register'], guard, async (req, res) => {
    const email = clean(req.body.email, 160, 'email').toLowerCase();
    const password = req.body.password;
    check(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), 'Enter a valid email address.');
    check(typeof password === 'string' && password.length >= 8 && Buffer.byteLength(password) <= 72,
      'Use a password of at least 8 characters and at most 72 bytes.');
    if (req.path === '/api/register') {
      const name = clean(req.body.fullName, 60, 'name');
      const user = await createAccount(name, email, password);
      return signIn(res, user);
    }
    const user = await User.findOne({ email }).select('+passwordHash');
    if (!user || !await bcrypt.compare(password, user.passwordHash)) {
      throw new AppError('Incorrect email or password.', 401);
    }
    signIn(res, user);
  });
  app.use('/api', async (req, res, next) => {
    const user = await getUser(req);
    check(user, 'Please sign in again.', 401);
    req.userId = user._id;
    next();
  });
}
