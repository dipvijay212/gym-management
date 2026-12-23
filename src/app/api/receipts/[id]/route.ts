import { getPayment } from "@/features/payments/service";
import { renderReceipt } from "@/features/payments/receipt";
import { receiptLabel } from "@/lib/counters";
import { fetchImage } from "@/lib/images";
import { readPage } from "@/lib/session";
import { id as uuid } from "@/lib/validation";

export async function GET(_: Request, { params }: RouteContext<"/api/receipts/[id]">) {
  const { id } = await params;
  if (!uuid.safeParse(id).success) return new Response(null, { status: 404 });
  const data = await readPage("payments.view", async (ctx) => ({ gym: ctx.gym, payment: await getPayment(ctx, id) }));
  if (!data.payment) return new Response(null, { status: 404 });
  const logo = data.gym.logoId ? await fetchImage(data.gym.logoId).catch(() => null) : null;
  const pdf = await renderReceipt(data.gym, data.payment, logo);
  const name = receiptLabel(data.payment.receipt_period, data.payment.receipt_no).replace("/", "-");
  return new Response(new Uint8Array(pdf), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="receipt-${name}.pdf"`, "Cache-Control": "private, no-store" },
  });
}
