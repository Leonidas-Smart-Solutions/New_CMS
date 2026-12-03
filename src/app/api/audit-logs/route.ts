import { readQuery, route } from "@/lib/api";
import { listAuditLogs } from "@/services/audit.service";

export const GET = route({ permission: "audit.view" }, async ({ req }) => listAuditLogs(readQuery(req)));
