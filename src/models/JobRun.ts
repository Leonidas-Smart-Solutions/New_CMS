import { createModel, createSchema, Schema } from "./base";

/**
 * One row per background job ("reminders"). `nextRunAt` doubles as the lock: a run claims the
 * job by atomically pushing it forward, so two servers / requests never run it at the same time.
 */
const jobRunSchema = createSchema({
  name: { type: String, required: true, unique: true },
  nextRunAt: { type: Date },
  startedAt: { type: Date },
  finishedAt: { type: Date },
  trigger: { type: String }, // internal | cron | poll
  lastResult: { type: Schema.Types.Mixed },
  lastError: { type: String, default: null },
  runs: { type: Number, default: 0 },
});

export const JobRun = createModel("JobRun", jobRunSchema);
