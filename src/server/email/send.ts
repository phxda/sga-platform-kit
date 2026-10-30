import "server-only";
import { emailTransport } from "@/lib/env";

export type Email = {
  to: string;
  subject: string;
  html: string;
  text: string;
};

/**
 * Sends one email. With RESEND_API_KEY it goes through Resend; in local development without
 * a key it is written to the console and nothing is sent (src/lib/env.ts decides).
 */
export async function sendEmail(email: Email): Promise<void> {
  const transport = emailTransport(process.env);
  if (transport === "console") {
    console.info(
      `[email:console] to=${email.to} subject="${email.subject}"\n${email.text}`,
    );
    return;
  }
  const from = process.env.EMAIL_FROM;
  if (!from) throw new Error("EMAIL_FROM is required to send email.");
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: email.to,
      subject: email.subject,
      html: email.html,
      text: email.text,
    }),
  });
  if (!response.ok) {
    throw new Error(`Resend refused the email (${response.status}).`);
  }
}
