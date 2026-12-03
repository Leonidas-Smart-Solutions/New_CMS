import type { SessionUser } from "@/lib/auth";
import { ACTIVE_APPOINTMENT_STATUSES, type AppointmentStatus } from "@/lib/constants";
import { can } from "@/lib/permissions";
import { ActionButton } from "@/components/forms/ActionButton";
import { completeAppointmentFields, completeFollowUpFields, reasonFields, rescheduleFields } from "@/components/forms/definitions";

/** Complete / reschedule / cancel buttons for a follow-up — same on every page that lists them. */
export function FollowUpActions({ followUp }: { followUp: { _id: string; status: string; dueAt: string } }) {
  if (!["pending", "missed"].includes(followUp.status)) return null;
  const url = `/api/followups/${followUp._id}`;
  return (
    <div className="flex flex-wrap gap-1.5">
      <ActionButton size="sm" label="Complete" title="Complete follow-up" fields={completeFollowUpFields()} action={{ url, method: "PATCH", extra: { action: "complete" }, submitLabel: "Mark complete" }} />
      <ActionButton size="sm" variant="secondary" label="Reschedule" fields={rescheduleFields("dueAt", followUp.dueAt)} action={{ url, method: "PATCH", extra: { action: "reschedule" } }} />
      <ActionButton size="sm" variant="ghost" label="Cancel" title="Cancel follow-up" fields={reasonFields()} action={{ url, method: "PATCH", extra: { action: "cancel" }, submitLabel: "Cancel follow-up" }} />
    </div>
  );
}

/** Confirm / reschedule / cancel / outcome buttons for an appointment. */
export function AppointmentActions({ appointment, user }: {
  appointment: { _id: string; status: AppointmentStatus; scheduledAt: string; assignedBdr?: { _id: string } | null };
  user: SessionUser;
}) {
  if (!ACTIVE_APPOINTMENT_STATUSES.includes(appointment.status)) return null;
  const url = `/api/appointments/${appointment._id}`;
  const canRecord = can(user, "appointments.outcome") && (user.scope !== "own" || appointment.assignedBdr?._id === user.id);
  return (
    <div className="flex flex-wrap gap-1.5">
      {canRecord && (
        <>
          <ActionButton size="sm" label="Complete" title="Record meeting outcome" fields={completeAppointmentFields()} action={{ url, method: "PATCH", extra: { action: "complete" }, submitLabel: "Save outcome" }} />
          <ActionButton size="sm" variant="secondary" label="No show" confirmText="Mark this appointment as a no-show? You'll be asked to schedule a follow-up." action={{ url, method: "PATCH", extra: { action: "no_show" }, submitLabel: "Mark no-show" }} />
        </>
      )}
      {appointment.status !== "confirmed" && (
        <ActionButton size="sm" variant="secondary" label="Confirm" confirmText="Mark as confirmed by the prospect?" action={{ url, method: "PATCH", extra: { action: "confirm" } }} />
      )}
      <ActionButton size="sm" variant="secondary" label="Reschedule" fields={rescheduleFields("scheduledAt", appointment.scheduledAt)} action={{ url, method: "PATCH", extra: { action: "reschedule" } }} />
      <ActionButton size="sm" variant="ghost" label="Cancel" title="Cancel appointment" fields={reasonFields()} action={{ url, method: "PATCH", extra: { action: "cancel" }, submitLabel: "Cancel appointment" }} />
    </div>
  );
}
