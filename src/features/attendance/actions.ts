"use server";
import { write } from "@/lib/session";
import { checkIn, checkInSchema } from "./service";

export async function checkInAction(input: unknown) {
  return write("attendance.checkin", checkInSchema, input, checkIn);
}
