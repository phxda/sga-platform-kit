// State shared by the simple form actions (sign-in, profile) and their pages.
export type FormState = {
  status: "idle" | "sent" | "error";
  message: string;
  fieldErrors?: Record<string, string[]>;
};

export const IDLE: FormState = { status: "idle", message: "" };
