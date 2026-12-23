"use server";
import { write } from "@/lib/session";
import { addFollowUp, followUpSchema } from "./service";

export async function addFollowUpAction(input: unknown) {
  return write("followups.add", followUpSchema, input, addFollowUp);
}
