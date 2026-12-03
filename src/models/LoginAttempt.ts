import { LOGIN_WINDOW_MINUTES } from "@/lib/constants";
import { createModel, Schema } from "./base";

/** Failed logins, auto-expired by MongoDB. Shared by all server instances, so it still works when scaled out. */
const loginAttemptSchema = new Schema(
  {
    key: { type: String, required: true, index: true },
    createdAt: { type: Date, default: Date.now, expires: LOGIN_WINDOW_MINUTES * 60 },
  },
  { versionKey: false },
);

export const LoginAttempt = createModel("LoginAttempt", loginAttemptSchema);
