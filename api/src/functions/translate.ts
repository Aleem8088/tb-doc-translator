import { app, HttpRequest, HttpResponseInit, InvocationContext } from "@azure/functions";
import {
  getTextTranslatorConfig,
  getTranslatorConfig,
  getVisionConfig,
  isMockMode,
} from "../config";
import { translateDocument, TranslatorApiError, UploadedFile } from "../translatorClient";
import { translateImagesInXlsx } from "../imageTranslator";
import { ocrImage } from "../visionClient";
import { translateTexts } from "../textTranslator";
import { parseGlossary, GlossaryEntry } from "../glossary";

const DEFAULT_CONTENT_TYPE = "application/octet-stream";

/**
 * Accepts a multipart/form-data upload (document + languages + optional glossary),
 * translates every text carrier, and streams the translated file back.
 *
 * Text carriers handled:
 *  - cells / shapes / text boxes / charts  -> Document Translation
 *  - text baked into raster images         -> Vision OCR + Text translate + overlay
 */
export async function translate(
  request: HttpRequest,
  context: InvocationContext
): Promise<HttpResponseInit> {
  let form: FormData;
  try {
    form = await request.formData();
  } catch (err) {
    context.error("Failed to parse multipart form", err);
    return json(400, { error: "Request must be multipart/form-data." });
  }

  const targetLanguage = str(form.get("targetLanguage"));
  const sourceLanguage = str(form.get("sourceLanguage")) || undefined;
  const translateImages = isTruthy(str(form.get("translateImages")));
  if (!targetLanguage) {
    return json(400, { error: "targetLanguage is required." });
  }
  if (sourceLanguage && sourceLanguage === targetLanguage) {
    return json(400, { error: "Source and target languages must differ." });
  }

  const documentField = form.get("document");
  if (!(documentField instanceof Blob) || documentField.size === 0) {
    return json(400, { error: "A non-empty 'document' file is required." });
  }
  const document = await toUploadedFile(documentField, "document");

  let glossary: UploadedFile | undefined;
  const glossaryField = form.get("glossary");
  if (glossaryField instanceof Blob && glossaryField.size > 0) {
    glossary = await toUploadedFile(glossaryField, "glossary.csv");
  }

  // Offline demo: echo the document so the upload/download flow works without Azure.
  if (isMockMode()) {
    context.log("MOCK_TRANSLATION enabled — returning the document unchanged.");
    return fileResponse(
      Buffer.from(document.data),
      document.contentType,
      outputName(document.filename, targetLanguage)
    );
  }

  let translatorConfig;
  try {
    translatorConfig = getTranslatorConfig();
  } catch (err) {
    context.error(err);
    return json(500, { error: (err as Error).message });
  }

  try {
    const result = await translateDocument(translatorConfig, {
      document,
      glossary,
      sourceLanguage,
      targetLanguage,
    });

    let output = result.data;
    if (translateImages && isXlsx(result.filename, document.filename)) {
      output = await maybeTranslateImages(context, output, {
        sourceLanguage,
        targetLanguage,
        glossary,
      });
    }

    return fileResponse(output, result.contentType, result.filename);
  } catch (err) {
    if (err instanceof TranslatorApiError) {
      context.error("Translator API error", err.statusCode, err.detail);
      const status = err.statusCode >= 400 && err.statusCode < 500 ? err.statusCode : 502;
      return json(status, { error: "Translation failed.", detail: err.detail });
    }
    context.error("Unexpected error", err);
    return json(500, { error: "Unexpected error during translation." });
  }
}

interface ImageStepOptions {
  sourceLanguage?: string;
  targetLanguage: string;
  glossary?: UploadedFile;
}

async function maybeTranslateImages(
  context: InvocationContext,
  xlsx: Buffer,
  opts: ImageStepOptions
): Promise<Buffer> {
  const visionConfig = getVisionConfig();
  if (!visionConfig) {
    context.warn("translateImages requested but VISION_ENDPOINT/VISION_KEY not set — skipping images.");
    return xlsx;
  }
  const textConfig = getTextTranslatorConfig();
  const entries: GlossaryEntry[] = glossaryEntries(opts.glossary);

  const result = await translateImagesInXlsx(xlsx, {
    ocr: (image) => ocrImage(visionConfig, image),
    translate: (texts) =>
      translateTexts(textConfig, texts, {
        to: opts.targetLanguage,
        from: opts.sourceLanguage,
        glossary: entries,
      }),
  });
  context.log(
    `Image translation: ${result.imagesProcessed} image(s), ${result.linesTranslated} line(s).`
  );
  return result.buffer;
}

function glossaryEntries(glossary?: UploadedFile): GlossaryEntry[] {
  if (!glossary) return [];
  try {
    return parseGlossary(Buffer.from(glossary.data).toString("utf8"));
  } catch {
    return [];
  }
}

function isXlsx(...names: string[]): boolean {
  return names.some((n) => n.toLowerCase().endsWith(".xlsx"));
}

function isTruthy(value: string): boolean {
  return ["true", "on", "1", "yes"].includes(value.toLowerCase());
}

function str(value: FormDataEntryValue | null): string {
  return typeof value === "string" ? value.trim() : "";
}

function outputName(filename: string, targetLanguage: string): string {
  const dot = filename.lastIndexOf(".");
  const base = dot === -1 ? filename : filename.slice(0, dot);
  const ext = dot === -1 ? "" : filename.slice(dot);
  return `${base}.${targetLanguage}${ext}`;
}

async function toUploadedFile(blob: Blob, fallbackName: string): Promise<UploadedFile> {
  const filename = (blob instanceof File && blob.name) || fallbackName;
  const contentType = blob.type || DEFAULT_CONTENT_TYPE;
  const data = await blob.arrayBuffer();
  return { filename, contentType, data };
}

function fileResponse(data: Buffer, contentType: string, filename: string): HttpResponseInit {
  return {
    status: 200,
    body: data,
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": `attachment; filename="${encodeURIComponent(filename)}"`,
    },
  };
}

function json(status: number, body: unknown): HttpResponseInit {
  return { status, jsonBody: body };
}

app.http("translate", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "translate",
  handler: translate,
});
