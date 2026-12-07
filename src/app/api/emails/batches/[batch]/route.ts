import { after } from "next/server";
import { readJson, route } from "@/lib/api";
import { badRequest } from "@/lib/errors";
import { batchFailures, cancelBatch, pollEmailQueue, retryBatch } from "@/services/email-send.service";

type P = { batch: string };

export const maxDuration = 60;

/** GET → the batch's failed emails with the reason. */
export const GET = route<P>({ permission: "leads.bulkEmail" }, async ({ user, params }) => batchFailures(user, params.batch));

/** POST { action: "cancel" | "retry" } → stop what hasn't gone out yet, or queue the failed ones again. */
export const POST = route<P>({ permission: "leads.bulkEmail" }, async ({ req, user, params }) => {
  const { action } = (await readJson(req)) as { action?: string };
  if (action === "cancel") return cancelBatch(user, params.batch);
  if (action === "retry") {
    const result = await retryBatch(user, params.batch);
    if (result.requeued) after(() => pollEmailQueue().catch((e) => console.error("[mail] queue run failed", e)));
    return result;
  }
  throw badRequest("Unknown action");
});
