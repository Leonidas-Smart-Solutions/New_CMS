import mongoose from "mongoose";
import { connectDB } from "@/lib/db";

/** Health check for load balancers / uptime monitors (AWS ALB, App Runner, etc.). */
export async function GET() {
  try {
    await connectDB();
    await mongoose.connection.db?.admin().ping();
    return Response.json({ status: "ok" });
  } catch {
    return Response.json({ status: "error" }, { status: 503 });
  }
}
