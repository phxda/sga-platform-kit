# Decisions

SGA answered these questions on 30 Oct 2026. Where a decision differs from `SPEC.md`, the decision wins. Anything marked **Default** was not specified by SGA; it is a starting value that administrators can change in Settings without code.

## D1. Positions and roles

SGA wants to assign positions themselves. So positions are **data, not code**: administrators invite people, give them one or more positions, can add new positions, and can change which permission tier a position grants, all in Settings.

A person can hold several positions (for example, a Class of 2028 Senator who is also Chair of Academic Affairs). Their permissions are the union of their positions' tiers.

Starting positions (seed these):

| Position | Group | Default tier |
|---|---|---|
| President | Executive | Leadership |
| Vice President (Exec VP) | Executive | Leadership |
| Secretary | Executive | Leadership |
| Treasurer | Executive | Executive |
| Director of Communications | Executive | Executive |
| Programming Chair | Executive | Executive |
| President of the Senate (POTS) | Senate, internal | Leadership |
| Vice President of the Senate (VPOTS) | Senate, internal | Leadership |
| Committee Chair (one per committee) | Senate, internal | Committee Lead |
| Committee Vice Chair (one per committee) | Senate, internal | Committee Lead |
| Caucus Senator | Senate, external | Senator |
| Class of YYYY Senator (class year stored on the assignment) | Senate, external | Senator |
| KSAS Senator | Senate, external | Senator |
| WSE Senator | Senate, external | Senator |
| RSO Senator | Senate, external | Senator |
| SGA Advisor | Advisor | Viewer |
| LEED Director | Advisor | Viewer |

Tiers, from least to most access: **Viewer**, **Executive**, **Senator**, **Committee Lead**, **Leadership**. Their capabilities are in the access matrix in `ARCHITECTURE-BRIEF.md`.

**Default:** Committee Vice Chairs get the same committee powers as Chairs. Treasurer, Director of Communications and Programming Chair (the Executive tier) can log communications, contacts, decisions and follow-ups but cannot create initiatives; admins can move any of these positions to another tier.

## D2. Who creates initiatives

Senators **and Leadership** create initiatives. Committee Leads are Senators, so they can too. Viewer and Executive tiers cannot.

## D3. Administrators

All five Leadership positions are administrators: President, Vice President, Secretary, POTS, VPOTS. There is no separate admin flag; Leadership tier includes administration (members, positions, invitations, settings).

## D4. Reports access

- Senators see their own Senator report inside My Work.
- Committee Leads generate their committee's report from the Committees tab.
- The Reports and Analytics tab is Leadership-only.

## D5. Accounts

**Invite only.** Leadership sends invitations by email and picks the person's positions (plus committee for chairs and vice chairs, and class year for class senators). Sign-in uses an emailed magic link. An email address without an accepted invitation cannot sign in. **Default:** invitations expire after 14 days and can be resent.

## D6. Overdue updates, reminders, escalation

Administrators adjust all of this in **Settings > Reminders**, no code needed.

- An initiative's update is overdue when it has had no progress update for **14 days** (Default).
- A task or follow-up is overdue the day after its due date.
- When something becomes overdue, the owner gets **one** reminder (in-app and email).
- If it is still overdue **3 days** later (Default; 0 means "at the same time as the reminder"), it escalates: the **Exec Vice President and POTS** are notified and the item appears in the dashboard's Needs attention list. The escalation recipients are a setting (a list of positions).

## D7. Deleting an initiative

A Senator's "delete" **marks their own initiative Abandoned / Discontinued**. It stays in the record. Because the spec requires an outcome and explanation when an initiative is abandoned, the delete action asks for a short reason. They can only do this to initiatives they originated. Nothing is ever hard-deleted from the UI.

## D8. Branding

SGA will supply the JHU SGA logo later. Until then, use a **placeholder square that reads "SGA LOGO"**. The logo is a setting (Settings > Branding, upload an image); when set, it replaces the placeholder everywhere (sidebar, sign-in page, emails, PDF exports). Colors: JHU Heritage Blue `#002D72` and Spirit Blue `#68ACE5` as the brand colors.

## D9. Account ownership

A shared SGA-owned email account owns the Vercel, Supabase and email-sending (Resend) accounts so the platform survives turnover. Builders never create these accounts; launch steps are for humans (task 10.6).

## D10. Email and calendar integration

The easy version: email notifications (Resend) and a private calendar subscription link per user (ICS feed) that works with Google Calendar, Outlook and Apple Calendar. No two-way sync.

## D11. Screenshot / PDF autofill

SGA asked what it costs. Estimate with Claude Haiku 5.5 ($0.10 per million input tokens, $0.50 per million output, list prices as of Oct 2026):

| What | Tokens (approx.) | Cost each |
|---|---|---|
| One email screenshot | ~2,800 in, ~400 out | about $0.0005 |
| A 3-page PDF of meeting notes | ~9,000 in, ~400 out | about $0.001 |

At 400 uploads a month (40 people, 10 each) that is roughly **$0.20 to $0.40 per month**. If Haiku's accuracy isn't good enough and it's switched to Sonnet 5.5, the same volume is about **$4 per month**.

**Decision:** build it (task 9.1), switched off until an administrator turns it on. It needs an Anthropic API key in the environment (`ANTHROPIC_API_KEY`) and stops at a monthly cap of uploads (`AUTOFILL_MONTHLY_LIMIT`, Default 1,000). SGA should also set a spend limit in the Anthropic Console.

## D12. Next actions on contacts and departments

(2026-12-24) A next action added from a contact or department page is linked to that record and visible to **everyone who can view the record**, the same as on initiatives and communications. A next action linked to nothing stays visible only to its owner, its creator and Leadership.

## D13. Abandoning an initiative with open work

(2026-12-24) Abandoning an initiative **cancels its open next actions**, and the Abandon dialog says how many. Reopening the initiative does not restore them. Blockers stay on the record, but blockers on completed or abandoned initiatives no longer count as unresolved.

## D14. Initiatives page default

(2026-12-24) **Everyone** can choose "All initiatives", and the Initiatives page opens on it, so its count matches the dashboard. "Led by me", "Involving me" and, for committee leads, "My committee" remain as choices. This replaces the spec's rule that only exec and leadership get every filter.
