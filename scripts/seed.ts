/**
 * First-time setup (Application Flows §C1): creates the Admin, default settings and,
 * if SEED_DEMO_DATA=true, a demo team with sample leads so every screen has data.
 *
 *   npm run seed
 *
 * Safe to re-run: it skips anything that already exists.
 */
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import { SETTING_LISTS, type LeadStatus, type Role } from "../src/lib/constants";
import { Activity, Appointment, Client, FollowUp, Lead, Setting, Team, User, nextCode } from "../src/models";

const uri = process.env.MONGODB_URI;
if (!uri) throw new Error("MONGODB_URI is not set");
await mongoose.connect(uri);
await Promise.all(mongoose.modelNames().map((name) => mongoose.model(name).syncIndexes()));

const adminEmail = (process.env.SEED_ADMIN_EMAIL ?? "admin@crm.local").toLowerCase();
const adminPassword = process.env.SEED_ADMIN_PASSWORD ?? "Admin@12345";
const hash = (p: string) => bcrypt.hash(p, 12);

// 1. Admin
let admin = await User.findOne({ email: adminEmail });
if (!admin) {
  admin = await User.create({
    employeeCode: await nextCode("employee", "EMP", undefined, 4),
    name: "System Admin",
    email: adminEmail,
    role: "admin",
    passwordHash: await hash(adminPassword),
  });
  console.log(`✔ Admin created: ${adminEmail} / ${adminPassword}`);
} else {
  console.log(`• Admin already exists: ${adminEmail}`);
}

// 2. Settings lists
for (const [key, def] of Object.entries(SETTING_LISTS)) {
  await Setting.updateOne({ key }, { $setOnInsert: { key, values: [...def.defaults] } }, { upsert: true });
}
console.log("✔ Default settings lists ready");

// 3. Demo data
if (process.env.SEED_DEMO_DATA === "true" && !(await Team.exists({ name: "Sales Team A" }))) {
  const password = await hash("Demo@12345");
  const team = await Team.create({ name: "Sales Team A", description: "Demo team" });
  const mk = async (name: string, email: string, role: Role) =>
    User.create({ employeeCode: await nextCode("employee", "EMP", undefined, 4), name, email, role, team: team._id, passwordHash: password, designation: role.toUpperCase() });

  const manager = await mk("Meena Sharma", "manager@crm.local", "manager");
  await Team.updateOne({ _id: team._id }, { manager: manager._id });
  const bdrs = [await mk("Arun Kumar", "bdr1@crm.local", "bdr"), await mk("Divya Nair", "bdr2@crm.local", "bdr")];
  const callers = [await mk("Priya Raj", "telecaller1@crm.local", "telecaller"), await mk("Karthik S", "telecaller2@crm.local", "telecaller")];
  await User.create({ employeeCode: await nextCode("employee", "EMP", undefined, 4), name: "Kavitha Iyer", email: "hr@crm.local", role: "hr", passwordHash: password, designation: "HR Executive" });

  const companies = [
    "Acme Logistics", "Blue Ocean Retail", "Crest Healthcare", "Delta Manufacturing", "Evergreen Schools", "Fintrust Capital",
    "Greenfield Realty", "Horizon IT Services", "Indus Pharma", "Jupiter Foods", "Kavya Textiles", "Lotus Hospitals",
    "Metro Builders", "Nova Software", "Orbit Travels", "Pioneer Motors", "Quantum Labs", "Royal Furnishings",
    "Sunrise Exports", "Titan Engineering", "Unity Finance", "Vertex Analytics", "Wave Telecom", "Zenith Hotels",
  ];
  const statuses: LeadStatus[] = ["new", "new", "assigned", "contacted", "interested", "appointment_booked", "follow_up_required", "proposal_shared", "negotiation", "converted", "lost", "contacted"];
  const sources = SETTING_LISTS.lead_sources.defaults;
  const industries = SETTING_LISTS.industries.defaults;
  const day = 86_400_000;

  for (const [i, companyName] of companies.entries()) {
    const status = statuses[i % statuses.length];
    const caller = callers[i % 2];
    const bdr = status === "new" ? null : bdrs[i % 2];
    const createdAt = new Date(Date.now() - (40 - i) * day);
    const lead = await Lead.create({
      leadCode: await nextCode("lead", "LD"),
      companyName,
      contactPerson: `Contact ${i + 1}`,
      designation: "Manager",
      phone: `9198765${String(43210 + i).padStart(5, "0")}`,
      email: `contact${i + 1}@${companyName.toLowerCase().replace(/\s+/g, "")}.in`,
      industry: industries[i % industries.length],
      location: ["Chennai", "Bengaluru", "Mumbai", "Delhi", "Hyderabad"][i % 5],
      source: sources[i % sources.length],
      status,
      assignedTo: bdr?._id,
      assignedAt: bdr ? new Date(createdAt.getTime() + day) : undefined,
      dealValue: ["proposal_shared", "negotiation", "converted"].includes(status) ? 100000 + i * 25000 : undefined,
      lostReason: status === "lost" ? "Budget constraints" : undefined,
      createdBy: caller._id,
      createdAt,
    });
    await Activity.create({ lead: lead._id, type: "note", description: `Lead created by ${caller.name}`, user: caller._id, occurredAt: createdAt });
    if (bdr) await Activity.create({ lead: lead._id, type: "assignment", description: `Assigned to ${bdr.name} by ${manager.name}`, user: manager._id, occurredAt: lead.assignedAt ?? undefined });

    if (status === "follow_up_required" || status === "contacted") {
      const dueAt = new Date(Date.now() + (i % 3 === 0 ? -2 : 1) * 3_600_000 * (i + 2));
      await FollowUp.create({ followUpCode: await nextCode("followup", "FU"), lead: lead._id, assignedTo: bdr!._id, createdBy: bdr!._id, dueAt, type: "call", notes: "Discuss requirements", status: dueAt < new Date() ? "missed" : "pending" });
      await Lead.updateOne({ _id: lead._id }, { nextFollowUpAt: dueAt });
    }
    if (status === "appointment_booked") {
      const at = new Date(Date.now() + (i % 2 ? 3 : 26) * 3_600_000);
      await Appointment.create({ appointmentCode: await nextCode("appointment", "AP"), lead: lead._id, companyName, contactPerson: lead.contactPerson, scheduledAt: at, assignedBdr: bdr!._id, bookedBy: caller._id, mode: "online", meetingLink: "https://meet.google.com/abc-defg-hij" });
    }
    if (status === "converted") {
      const client = await Client.create({ clientCode: await nextCode("client", "CL"), lead: lead._id, companyName, contactPerson: lead.contactPerson, email: lead.email, phone: lead.phone, industry: lead.industry, services: ["Consulting"], agreementStartDate: new Date(), contractValue: lead.dealValue, accountManager: bdr!._id, createdBy: bdr!._id });
      await Lead.updateOne({ _id: lead._id }, { client: client._id, convertedAt: new Date(Date.now() - i * 3600_000) });
    }
  }
  console.log("✔ Demo team, users and sample leads created");
  console.log("  Demo logins (password Demo@12345): manager@crm.local, bdr1@crm.local, bdr2@crm.local, telecaller1@crm.local, hr@crm.local");
}

await mongoose.disconnect();
console.log("Done.");
