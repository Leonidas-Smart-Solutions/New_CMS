import type { Types } from "mongoose";

/** Shape of a DB document after JSON round-trip: ObjectIds and Dates become strings. */
export type Plain<T> = T extends Types.ObjectId
  ? string
  : T extends Date
    ? string
    : T extends Array<infer U>
      ? Plain<U>[]
      : T extends object
        ? { [K in keyof T]: Plain<T[K]> }
        : T;

/** Converts lean Mongo documents into plain JSON that can be passed to client components. */
export function serialize<T>(value: T): Plain<T> {
  return JSON.parse(JSON.stringify(value));
}
