import { route } from "@/lib/api";
import { restoreLead } from "@/services/lead.service";

export const POST = route<{ id: string }>({ permission: "leads.delete" }, async ({ user, params }) => restoreLead(user, params.id));
