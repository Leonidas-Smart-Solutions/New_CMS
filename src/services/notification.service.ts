import "server-only";
import type { ClientSession, Types } from "mongoose";
import type { SessionUser } from "@/lib/auth";
import { NOTIFICATION_GROUP_TYPES, NOTIFICATION_GROUPS, NOTIFICATION_TYPES, type NotificationGroup, type NotificationType } from "@/lib/constants";
import { parseDateRange } from "@/lib/dates";
import { escapeRegex, pageOptions, param, type Paginated, type SearchParams } from "@/lib/query";
import { serialize } from "@/lib/serialize";
import { Notification } from "@/models";

type Id = Types.ObjectId | string;

export type NotifyInput = {
  type: NotificationType;
  title: string;
  message: string;
  link?: string;
  /** Same key twice = one notification (used by the reminder job). */
  dedupeKey?: string;
};

/** Sends an in-app notification to one or more users, skipping nobody/duplicates. */
export async function notify(userIds: (Id | null | undefined)[], input: NotifyInput, session?: ClientSession) {
  const unique = [...new Set(userIds.filter(Boolean).map(String))];
  if (!unique.length) return;
  const docs = unique.map((user) => ({
    ...input,
    user,
    dedupeKey: input.dedupeKey ? `${input.dedupeKey}:${user}` : undefined,
  }));
  try {
    await Notification.insertMany(docs, { ordered: false, session });
  } catch (error) {
    // Duplicate dedupe keys are expected when a reminder was already sent.
    if ((error as { code?: number }).code !== 11000) throw error;
  }
}

export type NotificationRow = {
  _id: string;
  type: NotificationType;
  title: string;
  message: string;
  link?: string;
  isRead: boolean;
  createdAt: string;
};

/** Latest few for the bell (capped, so ?limit= can't pull the whole history). */
export async function listNotifications(user: SessionUser, { unreadOnly = false, limit = 20 } = {}) {
  const filter = { user: user._id, ...(unreadOnly ? { isRead: false } : {}) };
  const [rows, unread] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).limit(Math.min(50, Math.max(1, limit))).lean(),
    Notification.countDocuments({ user: user._id, isRead: false }),
  ]);
  return { data: serialize(rows) as unknown as NotificationRow[], unread };
}

/**
 * Full notification history for the Notifications page — only ever the signed-in user's own.
 * Filters: ?status=unread|read · ?group=leads|appointments|… · ?type= · ?q= (title/message) · ?from= ?to=
 */
export async function notificationHistory(user: SessionUser, params: SearchParams): Promise<Paginated<NotificationRow> & { unread: number; all: number }> {
  const { page, limit, skip } = pageOptions(params, 30);
  const filter: Record<string, unknown> = { user: user._id };
  const status = param(params, "status");
  if (status === "unread") filter.isRead = false;
  if (status === "read") filter.isRead = true;
  const group = param(params, "group");
  const type = param(params, "type");
  if (type && NOTIFICATION_TYPES.values.includes(type as NotificationType)) filter.type = type;
  else if (group && NOTIFICATION_GROUPS.values.includes(group as NotificationGroup)) filter.type = { $in: NOTIFICATION_GROUP_TYPES[group as NotificationGroup] };
  if (param(params, "from") || param(params, "to")) {
    const range = parseDateRange(param(params, "from"), param(params, "to"));
    filter.createdAt = { $gte: range.start, $lte: range.end };
  }
  const q = param(params, "q")?.trim().slice(0, 100);
  if (q && q.length >= 2) {
    const regex = new RegExp(escapeRegex(q), "i");
    filter.$or = [{ title: regex }, { message: regex }];
  }

  const [rows, total, unread, all] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit).lean(),
    Notification.countDocuments(filter),
    Notification.countDocuments({ user: user._id, isRead: false }),
    Notification.countDocuments({ user: user._id }),
  ]);
  return { data: serialize(rows) as unknown as NotificationRow[], total, page, limit, unread, all };
}

/** Marks the user's own notifications read (or unread again). Ids that aren't theirs are ignored. */
export async function markRead(user: SessionUser, ids: string[] | "all", read = true) {
  const valid = ids === "all" ? ids : ids.filter((id) => /^[a-f\d]{24}$/i.test(id)).slice(0, 500);
  const filter = valid === "all" ? { user: user._id } : { user: user._id, _id: { $in: valid } };
  await Notification.updateMany({ ...filter, isRead: !read }, { isRead: read });
}
