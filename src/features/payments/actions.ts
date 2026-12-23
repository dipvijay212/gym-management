"use server";
import { write } from "@/lib/session";
import { collectPayment, collectSchema, refundPayment, refundSchema, voidPayment, voidSchema } from "./service";

export async function collectPaymentAction(input: unknown) {
  return write("payments.collect", collectSchema, input, collectPayment);
}
export async function voidPaymentAction(input: unknown) {
  return write("payments.reverse", voidSchema, input, voidPayment);
}
export async function refundPaymentAction(input: unknown) {
  return write("payments.reverse", refundSchema, input, refundPayment);
}
