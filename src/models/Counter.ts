import type { ClientSession } from "mongoose";
import { createModel, Schema } from "./base";

const counterSchema = new Schema(
  { _id: { type: String, required: true }, seq: { type: Number, default: 0 } },
  { versionKey: false },
);

export const Counter = createModel("Counter", counterSchema);

/** Atomically returns the next readable code, e.g. nextCode("lead", "LD") → "LD-000124". */
export async function nextCode(name: string, prefix: string, session?: ClientSession, pad = 6) {
  const counter = await Counter.findOneAndUpdate(
    { _id: name },
    { $inc: { seq: 1 } },
    { upsert: true, returnDocument: "after", session },
  );
  return `${prefix}-${String(counter!.seq).padStart(pad, "0")}`;
}

/** Reserves `count` codes in one round trip (bulk import). */
export async function reserveCodes(name: string, prefix: string, count: number, pad = 6) {
  const counter = await Counter.findOneAndUpdate(
    { _id: name },
    { $inc: { seq: count } },
    { upsert: true, returnDocument: "after" },
  );
  const first = counter!.seq - count + 1;
  return Array.from({ length: count }, (_, i) => `${prefix}-${String(first + i).padStart(pad, "0")}`);
}
