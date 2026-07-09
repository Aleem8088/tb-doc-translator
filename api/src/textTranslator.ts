import { TextTranslatorConfig } from "./config";
import { GlossaryEntry } from "./glossary";

export interface TextTranslateOptions {
  to: string;
  from?: string;
  glossary?: GlossaryEntry[];
}

interface TranslateApiItem {
  translations: { text: string; to: string }[];
}

const MAX_ITEMS_PER_REQUEST = 100;

/**
 * Translates an array of short strings (e.g. OCR'd image lines) with the
 * Azure AI Translator Text API, applying the glossary via dynamic dictionary
 * markup so key terms render consistently.
 */
export async function translateTexts(
  config: TextTranslatorConfig,
  texts: string[],
  options: TextTranslateOptions
): Promise<string[]> {
  if (texts.length === 0) return [];

  const results: string[] = [];
  for (let i = 0; i < texts.length; i += MAX_ITEMS_PER_REQUEST) {
    const chunk = texts.slice(i, i + MAX_ITEMS_PER_REQUEST);
    const translated = await translateChunk(config, chunk, options);
    results.push(...translated);
  }
  return results;
}

async function translateChunk(
  config: TextTranslatorConfig,
  texts: string[],
  options: TextTranslateOptions
): Promise<string[]> {
  const url = new URL(`${config.endpoint}/translate`);
  url.searchParams.set("api-version", "3.0");
  url.searchParams.set("to", options.to);
  if (options.from) url.searchParams.set("from", options.from);

  const headers: Record<string, string> = {
    "Ocp-Apim-Subscription-Key": config.key,
    "Content-Type": "application/json",
  };
  if (config.region) headers["Ocp-Apim-Subscription-Region"] = config.region;

  const body = texts.map((text) => ({
    Text: applyGlossaryMarkup(text, options.glossary),
  }));

  const response = await fetch(url, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => "<no body>");
    throw new Error(`Text translation failed (${response.status}): ${detail}`);
  }

  const json = (await response.json()) as TranslateApiItem[];
  return json.map((item, idx) => item.translations?.[0]?.text ?? texts[idx]);
}

/**
 * Wraps glossary source terms in dynamic-dictionary markup so the service
 * forces the configured target term:
 *   <mstrans:dictionary translation="対策">countermeasure</mstrans:dictionary>
 */
export function applyGlossaryMarkup(
  text: string,
  glossary?: GlossaryEntry[]
): string {
  if (!glossary || glossary.length === 0) return text;
  // Longer terms first so multi-word terms win over their sub-words.
  const sorted = [...glossary].sort((a, b) => b.source.length - a.source.length);

  // Replace matches with opaque placeholders so an already-matched term is not
  // re-matched by a shorter overlapping term, then expand placeholders at the end.
  const markups: string[] = [];
  let result = text;
  for (const { source, target } of sorted) {
    const pattern = new RegExp(escapeRegExp(source), "g");
    result = result.replace(pattern, () => {
      const token = `\u0000${markups.length}\u0000`;
      markups.push(
        `<mstrans:dictionary translation="${escapeAttr(target)}">${source}</mstrans:dictionary>`
      );
      return token;
    });
  }
  // eslint-disable-next-line no-control-regex -- \u0000 is our internal placeholder delimiter
  return result.replace(/\u0000(\d+)\u0000/g, (_m, i) => markups[Number(i)]);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function escapeAttr(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
}
