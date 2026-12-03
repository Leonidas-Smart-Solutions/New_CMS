import "server-only";
import mongoose, { type ClientSession } from "mongoose";

/**
 * One cached connection per server process (survives hot reloads in dev and warm
 * serverless invocations). Works the same on Vercel, Lambda, ECS or a VPS.
 */
const globalForDb = globalThis as unknown as { mongoose?: Promise<typeof mongoose> };

export function connectDB() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is not set. Copy .env.example to .env.local.");
  // A failed first connect (network blip, Atlas restart) must not be cached, or every later request fails until restart.
  globalForDb.mongoose ??= mongoose
    .connect(uri, { maxPoolSize: 10, serverSelectionTimeoutMS: 10_000 })
    .then(async (m) => {
      await upgradeIndexes(m);
      return m;
    })
    .catch((error) => {
      globalForDb.mongoose = undefined;
      throw error;
    });
  return globalForDb.mongoose;
}

/**
 * One-off index changes that Mongoose can't make by itself (it only adds indexes). Safe to run on every
 * start: each step checks first and never fails the connection.
 */
async function upgradeIndexes(m: typeof mongoose) {
  try {
    // Notifications used to expire after 90 days; they are now kept as a full history.
    const notifications = m.connection.db?.collection("notifications");
    const indexes = notifications ? await notifications.indexes().catch(() => []) : [];
    const ttl = indexes.find((i) => i.expireAfterSeconds != null);
    if (notifications && ttl?.name) await notifications.dropIndex(ttl.name);
  } catch (error) {
    console.warn("[db] index upgrade skipped", (error as Error).message);
  }
}

/**
 * Runs `work` in a transaction. Falls back to running without one on a standalone
 * MongoDB server (transactions need a replica set — Atlas and `npm run db:local` have one).
 */
export async function withTransaction<T>(work: (session: ClientSession | undefined) => Promise<T>): Promise<T> {
  await connectDB();
  const session = await mongoose.startSession();
  try {
    return await session.withTransaction(() => work(session));
  } catch (error) {
    if (isNoReplicaSetError(error)) return work(undefined);
    throw error;
  } finally {
    await session.endSession();
  }
}

function isNoReplicaSetError(error: unknown) {
  const e = error as { code?: number; message?: string };
  return e?.code === 20 || /Transaction numbers are only allowed/i.test(e?.message ?? "");
}
