import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { homeFor } from "@/lib/permissions";

/** "/" sends each role to its landing page (dashboard, or Attendance for HR). */
export default async function Home() {
  const user = await getCurrentUser();
  redirect(user ? homeFor(user) : "/login");
}
