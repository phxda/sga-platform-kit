import "server-only";
import {
  Document,
  Image,
  Page,
  renderToBuffer,
  StyleSheet,
  Text,
  View,
} from "@react-pdf/renderer";
import type { ReactNode } from "react";
import { formatDate, todayIso } from "@/lib/dates";
import palette from "@/server/email/palette.json";
import { createClient } from "@/lib/supabase/server";
import type { InitiativeDoc } from "@/server/exports/initiative-data";
import type { ReportDoc } from "@/server/exports/report-data";

// PDF files (task 7.3): report summaries and the initiative handoff document. Built with
// @react-pdf/renderer from the same data the screens use. Letter paper, Helvetica (built in,
// so nothing is fetched), the logo from Settings > Branding or the "SGA LOGO" placeholder
// (D8). Colors come from the same literal palette the emails use (a PDF has no CSS variables).

/** Helvetica covers Latin-1; anything else would print as a wrong glyph, so it becomes "?". */
export function pdfText(text: string | null | undefined): string {
  return (text ?? "")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/…/g, "...")
    .replace(/[^\n\t\x20-\x7e -ÿ]/g, "?");
}

export type Logo = { data: Buffer; format: "png" | "jpg" } | null;

/** The uploaded logo (png or jpg; react-pdf cannot draw other formats), or null. */
export async function loadLogo(): Promise<Logo> {
  try {
    const supabase = await createClient();
    const { data: settings } = await supabase
      .from("settings")
      .select("logo_path")
      .maybeSingle();
    if (!settings?.logo_path) return null;
    const { data } = await supabase.storage
      .from("branding")
      .download(settings.logo_path);
    if (!data) return null;
    const bytes = Buffer.from(await data.arrayBuffer());
    if (bytes.subarray(0, 4).toString("hex") === "89504e47")
      return { data: bytes, format: "png" };
    if (bytes.subarray(0, 2).toString("hex") === "ffd8")
      return { data: bytes, format: "jpg" };
    return null;
  } catch {
    return null;
  }
}

const s = StyleSheet.create({
  page: {
    paddingTop: 44,
    paddingBottom: 56,
    paddingHorizontal: 48,
    fontFamily: "Helvetica",
    fontSize: 10,
    color: palette.ink,
    lineHeight: 1.35,
  },
  head: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingBottom: 10,
    borderBottomWidth: 2,
    borderBottomColor: palette.brand,
    marginBottom: 14,
  },
  logo: { width: 44, height: 44, objectFit: "contain" },
  placeholder: {
    width: 44,
    height: 44,
    borderWidth: 1.5,
    borderColor: palette.ink,
    alignItems: "center",
    justifyContent: "center",
  },
  placeholderText: { fontFamily: "Helvetica-Bold", fontSize: 8, lineHeight: 1 },
  org: { fontSize: 9, color: palette.inkMuted },
  title: {
    fontFamily: "Helvetica-Bold",
    fontSize: 18,
    color: palette.brand,
    marginTop: 2,
  },
  subtitle: { fontSize: 10, color: palette.inkMuted, marginTop: 2 },
  h2: {
    fontFamily: "Helvetica-Bold",
    fontSize: 12,
    color: palette.brand,
    marginTop: 14,
    marginBottom: 5,
  },
  h3: { fontFamily: "Helvetica-Bold", fontSize: 10, marginBottom: 2 },
  row: {
    flexDirection: "row",
    borderBottomWidth: 0.5,
    borderBottomColor: palette.inkMuted,
    paddingVertical: 3,
  },
  th: { fontFamily: "Helvetica-Bold", fontSize: 9, color: palette.inkMuted },
  cell: { paddingRight: 6 },
  right: { textAlign: "right" },
  block: { marginBottom: 7 },
  muted: { color: palette.inkMuted },
  footer: {
    position: "absolute",
    bottom: 26,
    left: 48,
    right: 48,
    flexDirection: "row",
    justifyContent: "space-between",
    fontSize: 8,
    color: palette.inkMuted,
  },
});

function Letterhead({
  logo,
  title,
  subtitle,
}: {
  logo: Logo;
  title: string;
  subtitle: string;
}) {
  return (
    <View style={s.head}>
      {logo ? (
        // eslint-disable-next-line jsx-a11y/alt-text -- react-pdf's Image has no alt text
        <Image style={s.logo} src={{ data: logo.data, format: logo.format }} />
      ) : (
        <View style={s.placeholder}>
          <Text style={s.placeholderText}>SGA</Text>
          <Text style={s.placeholderText}>LOGO</Text>
        </View>
      )}
      <View style={{ flex: 1 }}>
        <Text style={s.org}>
          Johns Hopkins University Student Government Association
        </Text>
        <Text style={s.title}>{pdfText(title)}</Text>
        <Text style={s.subtitle}>{pdfText(subtitle)}</Text>
      </View>
    </View>
  );
}

function Footer({ label }: { label: string }) {
  return (
    <View style={s.footer} fixed>
      <Text>
        {pdfText(label)}. Generated {formatDate(todayIso())}.
      </Text>
      <Text
        render={({ pageNumber, totalPages }) =>
          `Page ${pageNumber} of ${totalPages}`
        }
      />
    </View>
  );
}

function Shell({
  logo,
  title,
  subtitle,
  children,
}: {
  logo: Logo;
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  return (
    <Document
      title={pdfText(title)}
      author="SGA Platform"
      creator="SGA Platform"
    >
      <Page size="LETTER" style={s.page}>
        <Letterhead logo={logo} title={title} subtitle={subtitle} />
        {children}
        <Footer label={title} />
      </Page>
    </Document>
  );
}

function Table({
  headers,
  rows,
  numeric = [],
}: {
  headers: string[];
  rows: (string | number | boolean | null | undefined)[][];
  numeric?: number[];
}) {
  const width = (i: number) => (i === 0 ? 2.2 : 1);
  return (
    <View>
      <View style={s.row} fixed>
        {headers.map((h, i) => (
          <Text
            key={i}
            style={[
              s.th,
              s.cell,
              { flex: width(i) },
              numeric.includes(i) ? s.right : {},
            ]}
          >
            {pdfText(h)}
          </Text>
        ))}
      </View>
      {rows.length === 0 && (
        <View style={s.row}>
          <Text style={s.muted}>Nothing to show.</Text>
        </View>
      )}
      {rows.map((r, ri) => (
        <View key={ri} style={s.row} wrap={false}>
          {headers.map((_, i) => (
            <Text
              key={i}
              style={[
                s.cell,
                { flex: width(i) },
                numeric.includes(i) ? s.right : {},
              ]}
            >
              {pdfText(r[i] === null || r[i] === undefined ? "" : String(r[i]))}
            </Text>
          ))}
        </View>
      ))}
    </View>
  );
}

export async function reportPdf(doc: ReportDoc): Promise<Buffer> {
  const logo = await loadLogo();
  return renderToBuffer(
    <Shell logo={logo} title={doc.title} subtitle={doc.subtitle}>
      {doc.sections.map((section) => (
        <View key={section.heading}>
          <Text style={s.h2}>{pdfText(section.heading)}</Text>
          <Table
            headers={section.headers}
            rows={section.rows}
            numeric={section.numeric}
          />
        </View>
      ))}
    </Shell>,
  );
}

function Prose({ title, text }: { title: string; text: string | null }) {
  if (!text?.trim()) return null;
  return (
    <View style={s.block}>
      <Text style={s.h2}>{pdfText(title)}</Text>
      <Text>{pdfText(text)}</Text>
    </View>
  );
}

export async function initiativePdf(doc: InitiativeDoc): Promise<Buffer> {
  const logo = await loadLogo();
  return renderToBuffer(
    <Shell
      logo={logo}
      title={`${doc.ref}: ${doc.title}`}
      subtitle={`${doc.status}${doc.outcome ? `, ${doc.outcome}` : ""}. ${doc.category}.`}
    >
      <Table headers={["Detail", "Value"]} rows={doc.details} />
      <Prose title="Description and objectives" text={doc.description} />
      <Prose title="Progress summary" text={doc.progressSummary} />
      <Prose title="Outcome and explanation" text={doc.outcomeText} />
      <Prose title="Lessons learned" text={doc.lessonsLearned} />
      <Prose title="Handoff notes" text={doc.handoffNotes} />
      <Prose title="Notes" text={doc.notes} />

      <Text style={s.h2}>Blockers and support needed</Text>
      {doc.blockers.length === 0 && <Text style={s.muted}>None recorded.</Text>}
      {doc.blockers.map((b, i) => (
        <View key={i} style={s.block} wrap={false}>
          <Text style={s.h3}>{pdfText(b.heading)}</Text>
          <Text>{pdfText(b.body)}</Text>
        </View>
      ))}

      <Text style={s.h2}>Progress updates</Text>
      {doc.updates.length === 0 && <Text style={s.muted}>None yet.</Text>}
      {doc.updates.map((u, i) => (
        <View key={i} style={s.block} wrap={false}>
          <Text style={s.h3}>{pdfText(u.heading)}</Text>
          <Text>{pdfText(u.body)}</Text>
        </View>
      ))}

      <Text style={s.h2}>Communications</Text>
      {doc.communications.length === 0 && (
        <Text style={s.muted}>None linked.</Text>
      )}
      {doc.communications.map((c, i) => (
        <View key={i} style={s.block} wrap={false}>
          <Text style={s.h3}>{pdfText(c.heading)}</Text>
          <Text>{pdfText(c.body)}</Text>
        </View>
      ))}

      <Text style={s.h2}>Decisions</Text>
      {doc.decisions.length === 0 && <Text style={s.muted}>None linked.</Text>}
      {doc.decisions.map((d, i) => (
        <View key={i} style={s.block} wrap={false}>
          <Text style={s.h3}>{pdfText(d.heading)}</Text>
          <Text>{pdfText(d.body)}</Text>
        </View>
      ))}

      <Text style={s.h2}>Follow-ups</Text>
      <Table
        headers={["Follow-up", "Owner", "Due", "Status"]}
        rows={doc.tasks}
      />

      <Text style={s.h2}>Full history</Text>
      <Table headers={["Change", "When"]} rows={doc.history} />
    </Shell>,
  );
}
