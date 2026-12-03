import { route } from "@/lib/api";
import { appointmentIcs } from "@/services/appointment.service";

/** Downloads the appointment as an .ics file (Add to Google / Outlook / Apple calendar). */
export const GET = route<{ id: string }>({ permission: "appointments.view" }, async ({ user, params }) => {
  const { fileName, body } = await appointmentIcs(user, params.id);
  return new Response(body, {
    headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": `attachment; filename="${fileName}"` },
  });
});
