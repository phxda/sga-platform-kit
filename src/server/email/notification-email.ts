// The email for one notification (ARCHITECTURE.md section 9): the title, the detail and a link
// to the record. Plain HTML so every client renders it; colours come from palette.json.
import { formatDateTime } from "@/lib/dates";
import palette from "./palette.json";

export type NotificationEmailInput = {
  to: string;
  recipientName: string;
  title: string;
  body: string | null;
  /** App-relative, e.g. /initiatives/INI-0042. */
  url: string;
  createdAt: string;
  appUrl: string;
  logoUrl: string | null;
};

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function absoluteUrl(appUrl: string, path: string): string {
  return `${appUrl.replace(/\/+$/, "")}${path.startsWith("/") ? path : `/${path}`}`;
}

export function notificationEmail(input: NotificationEmailInput) {
  const link = absoluteUrl(input.appUrl, input.url);
  const settings = absoluteUrl(input.appUrl, "/account");
  const when = formatDateTime(input.createdAt);
  const text = [
    `Hi ${input.recipientName},`,
    "",
    input.title,
    input.body ?? "",
    "",
    `Open it: ${link}`,
    "",
    `Sent ${when}. Choose which notifications email you: ${settings}`,
  ]
    .filter((line, index, all) => line !== "" || all[index - 1] !== "")
    .join("\n");

  const logo = input.logoUrl
    ? `<img src="${escapeHtml(input.logoUrl)}" alt="SGA" width="40" height="40" style="display:block">`
    : `<div style="font:700 13px Arial,sans-serif;color:${palette.brand}">SGA Platform</div>`;

  const html = `<!doctype html>
<html lang="en"><body style="margin:0;background:${palette.canvas};font-family:Arial,sans-serif;color:${palette.ink}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="520" cellpadding="0" cellspacing="0" style="max-width:520px;background:${palette.surface};border-radius:6px;padding:28px">
<tr><td>${logo}</td></tr>
<tr><td style="padding-top:16px;font-size:18px;font-weight:700">${escapeHtml(input.title)}</td></tr>
${input.body ? `<tr><td style="padding-top:8px;font-size:15px;line-height:1.5">${escapeHtml(input.body)}</td></tr>` : ""}
<tr><td style="padding-top:20px"><a href="${escapeHtml(link)}" style="background:${palette.brand};color:${palette.onBrand};text-decoration:none;padding:12px 20px;border-radius:4px;font-size:15px;display:inline-block">Open in the SGA Platform</a></td></tr>
<tr><td style="padding-top:20px;font-size:13px;color:${palette.inkMuted}">Sent ${escapeHtml(when)}. <a href="${escapeHtml(settings)}" style="color:${palette.inkMuted}">Choose which notifications email you</a>.</td></tr>
</table></td></tr></table></body></html>`;

  return { to: input.to, subject: input.title, html, text };
}
