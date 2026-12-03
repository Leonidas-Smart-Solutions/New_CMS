import { readJson, route } from "@/lib/api";
import { saveCompanyProfile, updateSettingList } from "@/services/settings.service";

/** /api/settings/company → name + tagline; any other key → a dropdown list. */
export const PUT = route<{ key: string }>({ permission: "settings.manage" }, async ({ req, user, params }) =>
  params.key === "company" ? saveCompanyProfile(user, await readJson(req)) : updateSettingList(user, params.key, await readJson(req)),
);
