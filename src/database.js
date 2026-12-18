import mongoose from 'mongoose';
import { models } from './models.js';

export async function connect(uri) {
  await mongoose.connect(uri, { dbName: 'spendsense', serverSelectionTimeoutMS: 10000 });

  await Promise.all(models.map(model => model.init()));
}

export async function temporaryDatabase() {
  const { MongoMemoryReplSet } = await import('mongodb-memory-server-core');

  return MongoMemoryReplSet.create({
    binary: { version: '7.0.28' },
    replSet: { count: 1, storageEngine: 'wiredTiger',
      args: process.platform === 'linux' ? ['--nounixsocket'] : [] }
  });
}
