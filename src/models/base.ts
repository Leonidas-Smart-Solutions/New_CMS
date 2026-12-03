import mongoose, { Schema, type Model, type SchemaDefinition, type InferSchemaType } from "mongoose";

export { Schema };
export const { ObjectId } = Schema.Types;

/** Reference to another collection. */
export const ref = (model: string, required = false) => ({ type: ObjectId, ref: model, required });

/** Enum string field backed by a constants list (overloads keep the literal types for TypeScript). */
type EnumPath<V extends readonly string[]> = { type: StringConstructor; enum: V };
export function enumField<const V extends readonly string[]>(values: V): EnumPath<V> & { required: true };
export function enumField<const V extends readonly string[]>(values: V, opts: { required: false }): EnumPath<V> & { required: false };
export function enumField<const V extends readonly string[], D extends V[number]>(
  values: V,
  opts: { default: D },
): EnumPath<V> & { required: true; default: D };
export function enumField(values: readonly string[], opts: { default?: string; required?: boolean } = {}) {
  return { type: String, enum: values, required: opts.required ?? true, ...(opts.default ? { default: opts.default } : {}) };
}

/** Every collection gets createdAt/updatedAt and no __v field. */
export function createSchema<T extends SchemaDefinition>(definition: T) {
  return new Schema(definition, { timestamps: true, versionKey: false });
}

/** Reuses the compiled model across hot reloads. */
export function createModel<S extends Schema>(name: string, schema: S) {
  return (mongoose.models[name] as Model<InferSchemaType<S>>) ?? mongoose.model(name, schema);
}

export type DocOf<S extends Schema> = InferSchemaType<S> & { _id: mongoose.Types.ObjectId };
