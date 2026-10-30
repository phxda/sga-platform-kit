import { z } from "zod";
import { MAX_NAME_LENGTH } from "./invitation";

export const signInSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.email("Enter a valid email address")),
});

export const profileSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(1, "Enter your full name")
    .max(MAX_NAME_LENGTH, "Keep it under 120 characters"),
  preferredName: z
    .string()
    .trim()
    .max(MAX_NAME_LENGTH, "Keep it under 120 characters")
    .optional()
    .transform((value) => value || undefined),
});
