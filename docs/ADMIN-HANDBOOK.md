# SGA Platform: administrator handbook

Administrators are the five Leadership positions: President, Vice President, Secretary, President of the
Senate (POTS) and Vice President of the Senate (VPOTS). Everything here is under **Settings and Administration**
(the **Settings** tab). Its sections are: **Overview**, **Members**, **Positions**, **Lists**, **Custom fields**,
**Reminders**, **Finance**, **Branding** and **Autofill**. Open a section from the Settings page or the section links at the top.

Dates are shown in American format (for example, Nov 6, 2026).

## Invitations and members (Settings > Members)

Accounts are invite only. A person can sign in only after they accept an invitation.

1. Under **Invite someone**, enter the **Email** and, optionally, **Name (optional)**.
2. Under **Positions**, tick each position the person holds. A position marked for a committee shows
   **Choose a committee**. A class senator's position shows **Class year, e.g. 2028**. Enter it.
3. Choose **Send invitation**. The email has a link. Invitations expire after 14 days.

The **Invitations** table shows each invitation's status: **Pending**, **Expired**, **Accepted** or **Revoked**.
For a **Pending** or **Expired** invitation, choose **Resend** to send it again, or **Revoke** to cancel it.
If the email could not be sent, the page says so, and you can use **Resend**.

The **Members** table lists everyone with an account and their status, **Active** or **Deactivated**.
Choose **Deactivate** to block someone from signing in, or **Reactivate** to let them back. Their records are kept.
You cannot deactivate your own account.

Give people the positions they hold. A person's access is the combined access of all their positions. Do not give
someone a position only to let them see one thing.

## Positions and tiers (Settings > Positions)

Positions are data. You can add new ones and change the tier that decides what a position can do.

- **Add a position** asks for a **Name**, a **Group** (Executive, Senate (internal), Senate (external) or Advisor),
  and a **Tier**. Tick **Assigned with a committee** or **Assigned with a class year** if the position needs one.
  Choose **Add position**.
- Under **Positions and tiers**, change a position's tier with its tier menu (labelled "Tier for" the position).
  The tiers, from least to most access, are **Viewer**, **Executive**, **Senator**, **Committee Lead** and **Leadership**.
- Choose **Archive** on a position that is no longer used. **Restore** brings it back. Archived positions show "(archived)".

Default tiers: Committee Chairs and Vice Chairs are Committee Leads. Treasurer, Director of Communications and
Programming Chair are Executive. Caucus and class senators are Senators. SGA Advisor and LEED Director are Viewers.

## Reminders and escalation (Settings > Reminders)

Overdue updates, reminders and escalation. The next daily run reads the new values; nothing needs redeploying.

- **Overdue after (days)**: an initiative with no progress update for this many days is overdue. Default 14.
- **Escalate after (days)**: how long after the reminder before the recipients are told. Default 3. 0 means at the same time.
- **Escalation recipients**: everyone holding one of the ticked positions is notified. Default: the Exec Vice President and POTS.
- Choose **Save reminder settings**.

The owner gets one reminder when an item becomes overdue. If it is still overdue after the escalation delay, the
recipients are notified and the item appears in **Needs attention** on the Home Dashboard. A task or follow-up is
overdue the day after its due date. The daily job is described in `docs/scheduled-jobs.md`.

## Finance (Settings > Finance)

Finance requests are visible only to Leadership and to members of the Finance committee. This page sets when a request counts as stalled.

- **Stalled after (days)**: how long a request can stay in one status before it counts as stalled. The Home Dashboard's Finance block and My Work show the count.
- Choose **Save finance settings**.
- The statuses a request moves through are managed on the same page with the list controls (**Archive**, **Restore**). A status that requests use can be archived,
  or its requests moved to another status before it is deleted.

## Branding (Settings > Branding)

Until SGA uploads a logo, the platform shows a placeholder that reads "SGA LOGO".

- Under the file field labelled **Upload a logo (PNG, JPEG or WebP, up to 2 MB)**, choose a file and then **Upload logo**.
- The logo then shows in the sidebar, on the sign-in page, in emails and in PDF exports.
- **Remove logo** brings the placeholder back.

## Autofill (Settings > Autofill)

Autofill reads a screenshot or PDF and fills in a communication. It is off until an administrator turns it on.
It needs an Anthropic API key set on the server (`ANTHROPIC_API_KEY`).

- Tick **Autofill from screenshots and PDFs is on** to turn it on.
- **Monthly upload limit** caps uploads each month. Leave it blank to use the platform default of 1,000.
  When the limit is reached, uploads stop until next month.
- The line "This month: ... of ... uploads used" shows the usage.
- Choose **Save autofill settings**.

When it is on, members see **Fill from screenshot or PDF** on the communication form. At 400 uploads a month, Haiku costs about
$0.20 to $0.40 (decision D11). Set a spend limit in the Anthropic Console as well.

### Meeting minutes

Committees can upload meeting minutes (a PDF, a Word file or pasted text) and get suggested tasks and initiatives to accept or reject.
Minutes use the same API key, the same on/off switch and the same monthly limit as autofill, so every minutes upload counts toward the limit.

- Untick **Meeting minutes processing is on** to stop minutes uploads while autofill stays on. Unticking **Autofill from screenshots and PDFs is on** stops both.
- The line "Meeting minutes: N of this month's uploads" shows how many of the month's uploads were minutes.
- `MINUTES_MODEL` (server environment) chooses the model that reads minutes. It defaults to `claude-sonnet-5-5`; leave it unset unless told otherwise.
  Each set of minutes records the model that read it.
- **Privacy.** Minutes are sent to the Anthropic API when processed; the upload screen says so. Only the uploader, members affiliated with the committee and
  Leadership can read a set of minutes or its file. Minutes are found in search and in the end-of-term export only by people who can read them
  (the export is Leadership-only and includes minutes and their files).
- Uploaders see suggestions still waiting for a decision under **Minutes to review** in My Work.
- **Removing minutes.** Leadership can remove a set of minutes that was uploaded by mistake: open it and choose **Remove minutes**, then confirm.
  This deletes the minutes, all of their suggested items (waiting or decided) and the uploaded file, for everyone, and it cannot be undone.
  Tasks and initiatives already created from accepted items stay, and their "From the ... minutes of ..." line is kept as text.
  Removed minutes disappear from search, the committee's **Minutes** tab, My Work and the end-of-term export. The removal is recorded in the audit history.
  No one else sees **Remove minutes**; a Senator who uploaded the wrong file asks Leadership.

## Lists and custom fields

- **Lists** (Settings > Lists) holds the statuses, outcomes, categories, channels and communication statuses.
  Use **Archive** and **Restore** to retire or bring back an item.
- **Custom fields** (Settings > Custom fields) adds extra fields to initiatives, communications, contacts and
  departments. Use **Add a field**, and **Archive** or **Restore** to retire one.

## Starting a new term

1. Run the end-of-term export first (below), and keep the ZIP.
2. Under **Positions**, archive positions that no longer exist. Add any new ones.
3. Under **Members**, choose **Deactivate** for people who have left. Do not delete anyone.
4. Under **Invite someone**, invite the new senators and officers with their positions, committees and class years.
5. Check **Reminders**, **Finance** and **Autofill** (including the meeting minutes switch) still match what SGA wants.

Records from the old term stay in the platform, so do not clear them.

## End-of-term export (Settings > Overview)

Under **End-of-term export** on the Settings page, choose **Download end-of-term export**. Only Leadership can see it.
The ZIP holds one CSV per table (this includes finance requests, their actions and the finance settings, and meeting minutes with their suggestions),
a readable custom-field file, every attached document (including minutes files), and a `manifest.json`.
Members are exported without their sign-in links. Keep the file somewhere safe; it contains personal contact details and committee minutes.

To restore the export into a blank database, see `docs/exports.md`.
