import { z } from "zod";
import { PREFERENCE_EVENTS } from "@/lib/notifications";

export const markReadSchema = z.object({ id: z.string().uuid() });

export const emailPreferenceSchema = z.object({
  event: z.enum(PREFERENCE_EVENTS),
  emailEnabled: z.boolean(),
});
