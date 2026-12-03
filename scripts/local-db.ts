/**
 * Starts a local MongoDB replica set (transactions supported) on port 27017 — no MongoDB install needed.
 * Data is kept in ./.data/db between runs. Downloads the MongoDB binary on first run (~100 MB).
 *
 *   npm run db:local
 *
 * For production use MongoDB Atlas (or any MongoDB 6+ replica set) via MONGODB_URI.
 */
import { mkdirSync } from "node:fs";
import { MongoMemoryReplSet } from "mongodb-memory-server";

const dbPath = ".data/db";
mkdirSync(dbPath, { recursive: true });

const replSet = await MongoMemoryReplSet.create({
  replSet: { name: "rs0", count: 1, storageEngine: "wiredTiger" },
  instanceOpts: [{ port: 27017, dbPath }],
});

console.log(`\nLocal MongoDB is running → mongodb://127.0.0.1:27017/crm?replicaSet=rs0`);
console.log("Press Ctrl+C to stop. Data is saved in ./.data/db\n");

const stop = async () => {
  await replSet.stop({ doCleanup: false });
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
