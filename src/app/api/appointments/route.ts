import { readJson, readQuery, route } from "@/lib/api";
import { bookAppointment, listAppointments } from "@/services/appointment.service";

export const GET = route({ permission: "appointments.view" }, async ({ req, user }) => listAppointments(user, readQuery(req)));

export const POST = route({ permission: "appointments.view" }, async ({ req, user }) => bookAppointment(user, await readJson(req)));
