import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';

const content = [
  '# For your computer only. Keep this file out of submissions and version control.',
  'MONGODB_URI=',
  'JWT_SECRET=' + randomBytes(48).toString('hex'),
  'PORT=3000', ''
].join('\n');
try {
  writeFileSync('.env', content, { flag: 'wx', mode: 0o600 });
  console.log('Created .env with a private signing key.');
} catch (error) {
  if (error.code !== 'EEXIST') throw error;
  console.log('Kept your existing .env unchanged.');
}
console.log('Paste the Atlas driver URI after MONGODB_URI= in .env, save, then run npm start.');
