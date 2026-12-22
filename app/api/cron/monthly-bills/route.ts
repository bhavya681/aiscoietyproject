import type { NextRequest } from "next/server";
import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { requireCronSecret } from "@/app/lib/cronAuth";
import { connectDB as dbConnect } from "@/app/lib/mongodb";
import Society from "@/app/models/Society";
import Bill from "@/app/models/Bill";
import { runCronJob } from "@/app/lib/cronJobs";
import { generateFlatBills } from "@/app/lib/flatBillGeneration";

function monthKey(d = new Date()) { return `${d.getUTCFullYear()}-${String(d.getUTCMonth()+1).padStart(2,"0")}`; }
function prevMonthKey(d = new Date()) { const p = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth()-1, 1)); return `${p.getUTCFullYear()}-${String(p.getUTCMonth()+1).padStart(2,"0")}`; }

type MonthlyBillDetail = {
  societyId: string;
  ok?: boolean;
  created?: number;
  skipped?: number;
  message?: string;
};

export async function GET(request: NextRequest) {
  const gate = requireCronSecret(request);
  if (!gate.ok) return gate.response;
  try {
    const result = await runCronJob("monthly-bills", async () => {
      await dbConnect();
      const billingPeriod = monthKey();
      const prev = prevMonthKey();
      const societies = await Society.find({}).select("_id").lean();
      let created = 0;
      const details: MonthlyBillDetail[] = [];
      for (const s of societies) {
        const societyId = String(s._id);
        const sample = await Bill.findOne({ societyId, billingPeriod: prev }).sort({ createdAt: -1 }).lean();
        const fallbackPaise = Number(sample?.principalPaise ?? 0);
        const prevDue = sample?.dueDate ? new Date(sample.dueDate) : new Date();
        const day = Number.isFinite(prevDue.getTime()) ? prevDue.getUTCDate() : 10;
        const [y,m] = billingPeriod.split("-").map(Number);
        const due = new Date(Date.UTC(y, m-1, Math.min(day, 28)));
        try {
          const r = await generateFlatBills({
            societyId,
            billingPeriod,
            dueDate: due,
            creatorId: "000000000000000000000000",
            reason: `Monthly maintenance for ${billingPeriod}`,
            fallbackPaise: fallbackPaise > 0 ? fallbackPaise : undefined,
            usePricing: true,
            requestId: `cron-monthly-${societyId}-${billingPeriod}`,
          });
          created += r.created.length;
          details.push({ societyId, ok:true, created:r.created.length, skipped:r.skipped.length });
        } catch(err: unknown) {
          details.push({ societyId, ok:false, message: err instanceof Error ? err.message : "failed" });
        }
      }
      return { billingPeriod, societies: societies.length, created, details };
    });
    return apiSuccess(result, "Monthly bill generation job completed.", 200);
  } catch (e) {
    console.error("Cron monthly-bills error:", e);
    return apiError("Internal server error.", 500);
  }
}
