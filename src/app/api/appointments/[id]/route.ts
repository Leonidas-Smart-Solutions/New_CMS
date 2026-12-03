import { readJson, route } from "@/lib/api";
import { getAppointment, updateAppointment } from "@/services/appointment.service";

export const GET = route<{ id: string }>({ permission: "appointments.view" }, async ({ user, params }) => getAppointment(user, params.id));

/** Body: { action: "confirm" | "reschedule" | "cancel" | "complete" | "no_show", ... } */
export const PATCH = route<{ id: string }>({ permission: "appointments.view" }, async ({ req, user, params }) =>
  updateAppointment(user, params.id, await readJson(req)),
);
