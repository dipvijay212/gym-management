import { getRequestConfig } from "next-intl/server";
import en from "@/messages/en.json";

// To add Hindi: create messages/hi.json with the same keys and choose the locale here.
export default getRequestConfig(async () => ({ locale: "en", timeZone: "Asia/Kolkata", messages: en }));
