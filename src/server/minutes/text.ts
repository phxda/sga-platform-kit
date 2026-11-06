import { strFromU8, unzipSync } from "fflate";

// Plain text from a Word (.docx) file (task 12.1). A .docx is a zip; the body is the XML in
// word/document.xml. Only text runs are kept: no macros, embedded files or images are read,
// and the file is never executed. Deleted tracked changes are left out.

/** The unzipped body can't be larger than this, whatever the zip claims (zip bombs). */
const MAX_XML_BYTES = 30 * 1024 * 1024;

export class WordReadError extends Error {}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};

function decodeEntities(s: string) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, body: string) => {
    if (body[0] === "#") {
      const code =
        body[1].toLowerCase() === "x"
          ? parseInt(body.slice(2), 16)
          : parseInt(body.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : "";
    }
    return ENTITIES[body.toLowerCase()] ?? whole;
  });
}

/** The text of a WordprocessingML body: paragraphs on their own lines, tabs kept. */
export function wordXmlToText(xml: string): string {
  return decodeEntities(
    xml
      .replace(/<w:del\b[^>]*>[\s\S]*?<\/w:del>/g, "")
      .replace(/<w:delText\b[^>]*>[\s\S]*?<\/w:delText>/g, "")
      .replace(/<w:tab\s*\/>/g, "\t")
      .replace(/<w:(?:br|cr)\b[^>]*\/>/g, "\n")
      .replace(/<\/w:p>/g, "\n")
      .replace(/<[^>]+>/g, ""),
  )
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function wordToText(bytes: Uint8Array): string {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, {
      filter: (file) =>
        file.name === "word/document.xml" && file.originalSize <= MAX_XML_BYTES,
    });
  } catch {
    throw new WordReadError("That isn't a readable Word (.docx) file.");
  }
  const body = files["word/document.xml"];
  if (!body)
    throw new WordReadError("That isn't a readable Word (.docx) file.");
  return wordXmlToText(strFromU8(body));
}
