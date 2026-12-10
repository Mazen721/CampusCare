import mongoose from 'mongoose';
import { env } from './env';

/**
 * Cached Mongoose connection for serverless (Vercel) invocations.
 *
 * A warm function instance reuses the same module registry, so caching the
 * connect promise on globalThis keeps one connection pool per instance
 * instead of opening a new pool on every request. The pool is kept small
 * because many concurrent instances may exist at once and Atlas free tiers
 * cap total connections.
 */
interface MongooseCache {
  promise: Promise<typeof mongoose> | null;
}

const globalForMongoose = globalThis as typeof globalThis & {
  __campuscareMongoose?: MongooseCache;
};

const cache: MongooseCache = globalForMongoose.__campuscareMongoose ?? { promise: null };
globalForMongoose.__campuscareMongoose = cache;

export function connectToDatabase(): Promise<typeof mongoose> {
  if (mongoose.connection.readyState === 1) {
    return Promise.resolve(mongoose);
  }

  if (!cache.promise) {
    cache.promise = mongoose
      .connect(env.MONGODB_URI, {
        maxPoolSize: 5,
        serverSelectionTimeoutMS: 10_000,
      })
      .catch((error: unknown) => {
        // Never cache a rejected promise: the next invocation must retry.
        cache.promise = null;
        throw error;
      });
  }

  return cache.promise;
}
