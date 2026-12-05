import type { NextRequest } from "next/server";
import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { requireCronSecret } from "@/app/lib/cronAuth";
import { connectDB as dbConnect } from "@/app/lib/mongodb";
import Society from "@/app/models/Society";
import Bill from "@/app/models/Bill";
import { runCronJob } from "@/app/lib/cronJobs";
import { generateBills } from "@/app/lib/billingService";

function monthKey(d = new Date()) { return `${d.getUTCFullYear()}-${String(d.getUTCMonth()+1).padStart(2,"0")}`; }
function prevMonthKey(d = new Date()) { const p = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth()-1, 1)); return `${p.getUTCFullYear()}-${String(p.getUTCMonth()+1).padStart(2,"0")}`; }

export async function GET(request: NextRequest) {
  const gate = requireCronSecret(request);
  if (!gate.ok) return gate.response;
  try {
    const result = await runCronJob("monthly-bills", async () => {
      await dbConnect();
      const billingPeriod = monthKey();
      const prev = prevMonthKey();
      const societies = await Society.find({}).select("_id").lean();
      let created=0, skippedSocieties=0;
      const details: any[] = [];
      for (const s of societies as any[]) {
        const societyId = String(s._id);
        const sample:any = await Bill.findOne({ societyId, billingPeriod: prev }).sort({ createdAt: -1 }).lean();
        if (!sample) { skippedSocieties++; details.push({ societyId, skipped: true, reason: "No previous month bill template." }); continue; }
        const amountPaise = Number(sample.amountPaise ?? 0);
        if (!amountPaise) { skippedSocieties++; continue; }
        const prevDue = new Date(sample.dueDate);
        const day = Number.isFinite(prevDue.getTime()) ? prevDue.getUTCDate() : 10;
        const [y,m] = billingPeriod.split("-").map(Number);
        const due = new Date(Date.UTC(y, m-1, Math.min(day, 28)));
        try {
          const r = await generateBills({ societyId, billingPeriod, amountPaise, dueDate: due, actorId: "000000000000000000000000", idempotencyKey: `cron-monthly-${societyId}-${billingPeriod}`, requestId: `cron-monthly-${societyId}-${billingPeriod}` } as any);
          created += (r.created as any[])?.length ?? 0;
          details.push({ societyId, ok:true, created:(r.created as any[])?.length ?? 0, skipped:(r.skipped as any[])?.length ?? 0, replayed: r.replayed });
        } catch(err:any) {
          details.push({ societyId, ok:false, message: err?.message ?? 'failed' });
        }
      }
      return { billingPeriod, societies: societies.length, created, skippedSocieties, details };
    });
    return apiSuccess(result as any, "Monthly bill generation job completed.", 200);
  } catch (e) {
    console.error("Cron monthly-bills error:", e);
    return apiError("Internal server error.", 500);
  }
}
