import type { NextRequest } from "next/server";
import { apiError } from "@/app/lib/apiResponse";
import { isValidObjectId } from "@/app/lib/auth";
import { canManageSociety, getSocietyContext } from "@/app/lib/society";
import { connectDB as dbConnect } from "@/app/lib/mongodb";
import Payment from "@/app/models/Payment";
import PaymentAllocation from "@/app/models/PaymentAllocation";
import { buildReceiptPdf } from "@/app/lib/pdfDocuments";

function money(paise: number) { return `Rs ${(Number(paise || 0) / 100).toFixed(2)}`; }

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const societyResult = await getSocietyContext(request);
    if (!societyResult.ok) return apiError(societyResult.message, societyResult.status);
    const { context } = societyResult;
    const { id } = await params;
    if (!isValidObjectId(id)) return apiError("Invalid receipt id.", 400);
    await dbConnect();

    const ownerFilter: Record<string, unknown> = canManageSociety(context.membershipRole)
      ? { _id: id, societyId: context.societyId }
      : { _id: id, userId: context.auth.userId, societyId: context.societyId };

    const payment: any = await Payment.findOne(ownerFilter)
      .populate("userId", "name email flatNumber")
      .populate("societyId", "name")
      .populate("billId", "billingPeriod dueDate principalPaise interestPaise penaltyPaise")
      .lean();
    if (!payment) return apiError("Receipt not found.", 404);

    // Fetch payment allocation for breakdown
    const allocation = await PaymentAllocation.findOne({ paymentId: payment._id, societyId: context.societyId }).lean();

    const rows = [
      { label: "Amount paid", value: money(Number(payment.amountPaise ?? 0)), bold: true },
      { label: "Principal component", value: money(Number(allocation?.principalPaise ?? 0)) },
      { label: "Interest component", value: money(Number(allocation?.interestPaise ?? 0)) },
      { label: "Penalty component", value: money(Number(allocation?.penaltyPaise ?? 0)) },
    ];

    const bytes = await buildReceiptPdf({
      receiptNumber: String(payment._id),
      societyName: payment.societyId?.name ?? "Society",
      memberName: payment.userId?.name ?? "Member",
      flatNumber: payment.userId?.flatNumber ?? "",
      paymentDate: new Date(payment.paymentDate ?? payment.createdAt ?? Date.now()).toISOString().slice(0,10),
      method: payment.paymentMethod ?? "",
      reference: payment.transactionId ?? "",
      rows,
      notes: payment.reversalReason ? `Reversal reason: ${payment.reversalReason}` : "",
    });

    return new Response(Buffer.from(bytes), {
      headers: { "content-type": "application/pdf", "content-disposition": `attachment; filename=\"receipt-${String(payment._id)}.pdf\"`, "cache-control": "no-store" },
    });
  } catch (error) {
    console.error("Receipt PDF error:", error);
    return apiError("Internal server error.", 500);
  }
}
