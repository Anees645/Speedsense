import { setServers } from 'node:dns';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import mongoose from 'mongoose';
import { createApp } from './src/app.js';
import { createAccount } from './src/accounts.js';
import { loadExample } from './src/sample.js';
import { connect, temporaryDatabase } from './src/database.js';

const demo = process.argv.includes('--demo');
if (!demo && existsSync('.env')) process.loadEnvFile('.env');
const port = Number(process.env.PORT || 3000);
let replica, server;

async function start() {
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Invalid port');
  let demoUser, secret = process.env.JWT_SECRET;
  if (demo) {
    console.log('Starting a temporary MongoDB replica set. The first run downloads MongoDB.');
    replica = await temporaryDatabase();
    await connect(replica.getUri());
    secret = randomBytes(48).toString('hex');
    demoUser = await createAccount('Ayaan Malik', 'demo@example.test');
    await loadExample(demoUser._id);
    console.log('Demo data resets when this process stops. Use npm start with Atlas to keep records.');
    console.log('Local demo URI for mongosh or Compass:', replica.getUri('spendsense'));
  } else {
    if (!process.env.MONGODB_URI || !secret || secret.length < 32) {
      console.error('Run npm run setup, then add your MongoDB Atlas driver URI to .env. For a trial, run npm run demo.');
      process.exitCode = 1;
      return;
    }
    if (process.env.SPENDSENSE_GOOGLE_DNS === 'true') {
      setServers(['8.8.8.8', '8.8.4.4']);
      console.log('Using Google DNS for SpendSense DNS record lookups.');
    }
    await connect(process.env.MONGODB_URI);
    console.log('Connected to the spendsense database.');
  }
  const app = createApp({ secret, demoUser });
  await new Promise((resolve, reject) => {
    server = app.listen(port, '127.0.0.1', err => err ? reject(err) : resolve());
  });
  console.log('Open http://127.0.0.1:' + port + '   |   Press Ctrl+C to stop.');
}
let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  if (server?.listening) await new Promise(resolve => server.close(resolve));
  await mongoose.disconnect();
  if (replica) await replica.stop();
}
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, stop);
start().catch(async err => {
  if (err.code === 'EADDRINUSE') console.error('Port in use. Stop the other SpendSense process, then retry.');
  else if (demo) console.error('Demo startup failed.', err.name, err.code || '', 'Check the download and Node version. See README.md.');
  else console.error('Could not start.', err.name, err.code || '', 'Check your Atlas URI, database user and IP access list.');
  await stop();
  process.exitCode = 1;
});
