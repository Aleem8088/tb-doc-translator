import sharp from "sharp";
import { unzipSync, zipSync, Unzipped } from "fflate";
import { BoundingBox, OcrLine } from "./visionClient";

export interface OverlayItem {
  box: BoundingBox;
  text: string;
}

export interface ImagePipelineDeps {
  /** OCR one image, returning recognised lines with boxes. */
  ocr: (image: Buffer) => Promise<OcrLine[]>;
  /** Translate the OCR'd strings (order preserved). */
  translate: (texts: string[]) => Promise<string[]>;
}

export interface ImagePipelineResult {
  buffer: Buffer;
  imagesProcessed: number;
  linesTranslated: number;
}

const MEDIA_PREFIX = "xl/media/";
const RASTER_RE = /\.(png|jpe?g)$/i;

/**
 * Translates text baked into raster images inside an .xlsx:
 * unzip -> OCR each picture -> translate the strings -> overlay them back
 * over the original regions -> rezip. Non-image parts pass through untouched.
 */
export async function translateImagesInXlsx(
  fileBuffer: Buffer,
  deps: ImagePipelineDeps
): Promise<ImagePipelineResult> {
  const files: Unzipped = unzipSync(new Uint8Array(fileBuffer));
  let imagesProcessed = 0;
  let linesTranslated = 0;

  for (const path of Object.keys(files)) {
    if (!path.startsWith(MEDIA_PREFIX) || !RASTER_RE.test(path)) continue;

    const original = Buffer.from(files[path]);
    let lines: OcrLine[];
    try {
      lines = await deps.ocr(original);
    } catch {
      continue; // leave the image untouched if OCR fails
    }
    if (lines.length === 0) continue;

    const translations = await deps.translate(lines.map((l) => l.text));
    const items: OverlayItem[] = lines.map((line, i) => ({
      box: line.box,
      text: translations[i] ?? line.text,
    }));

    files[path] = new Uint8Array(await overlayTranslations(original, items));
    imagesProcessed++;
    linesTranslated += items.length;
  }

  return { buffer: Buffer.from(zipSync(files)), imagesProcessed, linesTranslated };
}

/**
 * Blanks each OCR region and draws the translated text over it, sized to fit.
 * Preserves the original image format (PNG/JPEG).
 */
export async function overlayTranslations(
  image: Buffer,
  items: OverlayItem[]
): Promise<Buffer> {
  const base = sharp(image);
  const meta = await base.metadata();
  const width = meta.width ?? 0;
  const height = meta.height ?? 0;
  if (!width || !height || items.length === 0) return image;

  const svg = buildOverlaySvg(width, height, items);
  const composited = base.composite([{ input: Buffer.from(svg), top: 0, left: 0 }]);

  const format = meta.format;
  if (format === "jpeg" || format === "jpg") return composited.jpeg().toBuffer();
  return composited.png().toBuffer();
}

export function buildOverlaySvg(
  width: number,
  height: number,
  items: OverlayItem[]
): string {
  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">`,
  ];
  for (const { box, text } of items) {
    const x = clamp(box.x, 0, width);
    const y = clamp(box.y, 0, height);
    const w = clamp(box.width, 0, width - x);
    const h = clamp(box.height, 0, height - y);
    if (w <= 0 || h <= 0) continue;

    const fontSize = fitFontSize(text, w, h);
    const baseline = y + h * 0.5 + fontSize * 0.35;
    parts.push(
      `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#ffffff"/>`,
      `<text x="${x + w / 2}" y="${baseline}" font-family="sans-serif" ` +
        `font-size="${fontSize}" fill="#000000" text-anchor="middle">${escapeXml(text)}</text>`
    );
  }
  parts.push("</svg>");
  return parts.join("");
}

function fitFontSize(text: string, width: number, height: number): number {
  const byHeight = height * 0.8;
  const byWidth = text.length > 0 ? width / (text.length * 0.6) : byHeight;
  return Math.max(6, Math.min(byHeight, byWidth));
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}
