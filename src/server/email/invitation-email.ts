// The invitation email (D5, D8). Plain HTML so every client renders it; colours come from
// palette.json because email clients can't use CSS variables.
import palette from "./palette.json";

export type InvitationEmailInput = {
  to: string;
  inviterName: string | null;
  link: string;
  expiresAt: Date;
  positionLabels: string[];
  /** Public URL of the uploaded logo (Settings > Branding), or null for the placeholder. */
  logoUrl: string | null;
};

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function invitationEmail(input: InvitationEmailInput) {
  const expires = input.expiresAt.toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "America/New_York",
  });
  const who = input.inviterName
    ? `${input.inviterName} has invited you`
    : "You have been invited";
  const positions = input.positionLabels.join(", ");
  const subject = "You're invited to the SGA Platform";

  const text = [
    `${who} to the Johns Hopkins SGA Platform.`,
    positions ? `Your positions: ${positions}.` : "",
    "",
    `Accept your invitation: ${input.link}`,
    "",
    `The link works until ${expires}. If you weren't expecting this, you can ignore it.`,
  ]
    .filter((line, index, all) => line !== "" || all[index - 1] !== "")
    .join("\n");

  const logo = input.logoUrl
    ? `<img src="${escapeHtml(input.logoUrl)}" alt="SGA" width="48" height="48" style="display:block">`
    : `<div style="width:48px;height:48px;border:2px solid ${palette.brand};color:${palette.brand};font:700 10px/1.1 Arial,sans-serif;text-align:center;display:table-cell;vertical-align:middle">SGA<br>LOGO</div>`;

  const html = `<!doctype html>
<html lang="en"><body style="margin:0;background:${palette.canvas};font-family:Arial,sans-serif;color:${palette.ink}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="520" cellpadding="0" cellspacing="0" style="max-width:520px;background:${palette.surface};border-radius:6px;padding:28px">
<tr><td>${logo}</td></tr>
<tr><td style="padding-top:16px;font-size:20px;font-weight:700">Welcome to the SGA Platform</td></tr>
<tr><td style="padding-top:12px;font-size:15px;line-height:1.5">${escapeHtml(who)} to the Johns Hopkins SGA Platform.${
    positions
      ? ` Your positions: <strong>${escapeHtml(positions)}</strong>.`
      : ""
  }</td></tr>
<tr><td style="padding-top:20px"><a href="${escapeHtml(input.link)}" style="background:${palette.brand};color:${palette.onBrand};text-decoration:none;padding:12px 20px;border-radius:4px;font-size:15px;display:inline-block">Accept your invitation</a></td></tr>
<tr><td style="padding-top:20px;font-size:13px;color:${palette.inkMuted}">The link works until ${escapeHtml(expires)}. If you weren't expecting this, you can ignore it.</td></tr>
</table></td></tr></table></body></html>`;

  return { to: input.to, subject, html, text };
}
