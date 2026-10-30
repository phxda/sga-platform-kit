/**
 * Demo content for the 2.1 prototypes. Static and invented, but shaped like
 * real SGA records so reviewers judge the design against realistic density.
 * Prototypes are viewed on Fri, Oct 30, 2026, in the Fall 2026 term.
 */
import type { StatusKind } from "@/lib/status-kinds";

export type Person = { name: string; initials: string; role: string };

export const people = {
  maya: {
    name: "Maya Okafor",
    initials: "MO",
    role: "Class of 2027 Senator",
  },
  owen: {
    name: "Owen Fitzgerald",
    initials: "OF",
    role: "Executive Vice President",
  },
  priya: {
    name: "Priya Natarajan",
    initials: "PN",
    role: "President of the Senate",
  },
  grace: { name: "Grace Liu", initials: "GL", role: "KSAS Senator" },
  samuel: { name: "Samuel Adeyemi", initials: "SA", role: "WSE Senator" },
  hannah: {
    name: "Hannah Kim",
    initials: "HK",
    role: "Student Services Vice Chair",
  },
  daniel: {
    name: "Daniel Reyes",
    initials: "DR",
    role: "Chair, Academic Affairs",
  },
  leo: { name: "Leo Marchetti", initials: "LM", role: "Treasurer" },
} satisfies Record<string, Person>;

export const term = {
  name: "Fall 2026 term",
  range: "Aug 24 – Dec 18, 2026",
  previous: "Spring 2026",
};

export type SummaryCard = {
  key: string;
  label: string;
  value: string;
  change: number;
  changeNote: string;
  secondary?: string;
  glyph?: StatusKind;
};

export const summaryCards: SummaryCard[] = [
  {
    key: "total",
    label: "Initiatives this term",
    value: "48",
    change: 6,
    changeNote: "vs. Spring 2026",
  },
  {
    key: "in-progress",
    label: "In progress",
    value: "21",
    change: 3,
    changeNote: "vs. Spring 2026",
    glyph: "active",
  },
  {
    key: "completed",
    label: "Completed",
    value: "9",
    change: 2,
    changeNote: "vs. Spring 2026",
    glyph: "done",
  },
  {
    key: "roadblocks",
    label: "Roadblocks for Leadership",
    value: "4",
    change: -1,
    changeNote: "vs. Spring 2026",
    glyph: "attention",
  },
  {
    key: "overdue-updates",
    label: "Overdue updates",
    value: "6",
    change: 2,
    changeNote: "vs. Spring 2026",
  },
  {
    key: "communications",
    label: "Active communications",
    value: "37",
    change: 9,
    changeNote: "vs. Spring 2026",
    secondary: "14 awaiting a reply",
  },
  {
    key: "overdue-follow-ups",
    label: "Overdue follow-ups",
    value: "5",
    change: 0,
    changeNote: "same as Spring 2026",
  },
];

export const statusDistribution: {
  kind: StatusKind;
  label: string;
  count: number;
}[] = [
  { kind: "proposed", label: "Proposed", count: 6 },
  { kind: "planned", label: "Planned", count: 8 },
  { kind: "active", label: "In Progress", count: 17 },
  { kind: "attention", label: "Requires Attention", count: 4 },
  { kind: "paused", label: "On Hold", count: 3 },
  { kind: "done", label: "Completed", count: 9 },
  { kind: "discontinued", label: "Abandoned / Discontinued", count: 1 },
];

export const outcomeDistribution = [
  { label: "Successful", count: 5 },
  { label: "Partially successful", count: 3 },
  { label: "Not successful", count: 1 },
  { label: "Useful outcome despite discontinuing", count: 1 },
];

export type AttentionRow = {
  id: string;
  title: string;
  detail: string;
  age: string;
  escalated?: string;
  action: string;
};

export type AttentionGroup = {
  key: string;
  label: string;
  total: number;
  rows: AttentionRow[];
};

export const needsAttention: AttentionGroup[] = [
  {
    key: "overdue-updates",
    label: "Initiatives with overdue updates",
    total: 6,
    rows: [
      {
        id: "INI-0038",
        title: "Free menstrual products in all Homewood restrooms",
        detail: "Led by Health, Safety, and Sustainability",
        age: "No update for 23 days",
        escalated: "Escalated Oct 20",
        action: "Request update",
      },
      {
        id: "INI-0051",
        title: "Late-night JHMI shuttle reliability",
        detail: "Led by Samuel Adeyemi",
        age: "No update for 17 days",
        action: "Request update",
      },
    ],
  },
  {
    key: "blockers",
    label: "Unresolved blockers",
    total: 4,
    rows: [
      {
        id: "INI-0042",
        title: "Overnight staffing for Brody is not funded",
        detail: "Extend Brody Learning Commons hours during finals",
        age: "Open 8 days",
        escalated: "Needs Leadership",
        action: "Request update",
      },
      {
        id: "INI-0029",
        title: "Finance needs the RSO portal cost before approving",
        detail: "RSO funding request portal",
        age: "Open 5 days",
        action: "Request update",
      },
    ],
  },
  {
    key: "awaiting",
    label: "Communications awaiting a response",
    total: 14,
    rows: [
      {
        id: "COM-0104",
        title: "Funding for overnight library staffing",
        detail: "Maya Okafor to Dr. Ruth Abernathy, Undergraduate Education",
        age: "Sent Oct 14, 16 days",
        action: "Log response",
      },
      {
        id: "COM-0099",
        title: "Menu labelling for the top 9 allergens",
        detail: "Hannah Kim to Marcus Bell, Hopkins Dining",
        age: "Sent Oct 8, 22 days",
        escalated: "Escalated Oct 27",
        action: "Log response",
      },
    ],
  },
  {
    key: "follow-ups",
    label: "Overdue follow-ups",
    total: 5,
    rows: [
      {
        id: "TSK-0250",
        title: "Send the revised shuttle survey to Transportation Services",
        detail: "Samuel Adeyemi, from COM-0095",
        age: "Due Oct 26, 4 days late",
        action: "Request update",
      },
      {
        id: "TSK-0258",
        title: "Draft the late-night study demand survey",
        detail: "Grace Liu, for INI-0042",
        age: "Due Oct 28, 2 days late",
        action: "Request update",
      },
    ],
  },
  {
    key: "no-owner",
    label: "Initiatives without an owner",
    total: 2,
    rows: [
      {
        id: "INI-0060",
        title: "Wellness days on the academic calendar",
        detail: "Proposed by Grace Liu on Oct 21",
        age: "9 days without an owner",
        action: "Assign owner",
      },
    ],
  },
];

export const recentlyCompleted = [
  {
    id: "INI-0033",
    title: "Dining dollars roll over between semesters",
    outcome: "Partially successful",
    closed: "Oct 27",
    lead: "Student Services",
  },
  {
    id: "INI-0019",
    title: "Public archive of Senate minutes and attendance",
    outcome: "Successful",
    closed: "Oct 22",
    lead: "Internal Affairs",
  },
  {
    id: "INI-0031",
    title: "Quiet study space in the Mattin Center",
    outcome: "Successful",
    closed: "Oct 15",
    lead: "Daniel Reyes",
  },
];

export const upcomingDeadlines = [
  {
    date: "Mon, Nov 2",
    id: "TSK-0262",
    title: "Confirm the voter registration tables at the Breezeway",
    kind: "Follow-up",
    owner: "Priya Natarajan",
  },
  {
    date: "Fri, Nov 6",
    id: "TSK-0261",
    title: "Get written confirmation of overnight staffing",
    kind: "Next action",
    owner: "Maya Okafor",
  },
  {
    date: "Mon, Nov 9",
    id: "INI-0047",
    title: "Voter registration drive for the Baltimore city election",
    kind: "Target date",
    owner: "Civic Engagement",
  },
  {
    date: "Fri, Nov 13",
    id: "INI-0029",
    title: "RSO funding request portal",
    kind: "Target date",
    owner: "Committee on Student Organizations",
  },
];
