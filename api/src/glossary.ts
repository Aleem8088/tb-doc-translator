/**
 * Parses a glossary file (CSV/TSV) into an ordered list of term pairs.
 * Expected header: source_term,target_term (header is optional/auto-detected).
 * Used for the Text API dynamic dictionary when translating OCR'd image text.
 */
export interface GlossaryEntry {
  source: string;
  target: string;
}

export function parseGlossary(content: string): GlossaryEntry[] {
  const entries: GlossaryEntry[] = [];
  const lines = content.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const delimiter = line.includes("\t") ? "\t" : ",";
    const [rawSource, rawTarget] = splitCsvLine(line, delimiter);
    const source = rawSource?.trim();
    const target = rawTarget?.trim();
    if (!source || !target) continue;
    // Skip a header row like "source_term,target_term".
    if (
      i === 0 &&
      /^source(_term|\b)/i.test(source) &&
      /^target(_term|\b)/i.test(target)
    ) {
      continue;
    }
    entries.push({ source, target });
  }
  return entries;
}

/** Minimal CSV splitter that honours double-quoted fields. */
function splitCsvLine(line: string, delimiter: string): [string, string?] {
  const fields: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      fields.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  fields.push(current);
  return [fields[0], fields[1]];
}
