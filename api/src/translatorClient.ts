import { TranslatorConfig } from "./config";

export interface UploadedFile {
  filename: string;
  contentType: string;
  data: ArrayBuffer;
}

export interface TranslateRequest {
  document: UploadedFile;
  glossary?: UploadedFile;
  sourceLanguage?: string;
  targetLanguage: string;
}

export interface TranslateResult {
  data: Buffer;
  contentType: string;
  filename: string;
}

/**
 * Calls the Azure AI Translator *synchronous* document translation endpoint,
 * which translates a single document in one request (no Blob storage plumbing).
 *
 * Docs: POST {endpoint}/translator/document:translate
 */
export async function translateDocument(
  config: TranslatorConfig,
  req: TranslateRequest
): Promise<TranslateResult> {
  const url = new URL(`${config.endpoint}/translator/document:translate`);
  url.searchParams.set("api-version", config.apiVersion);
  url.searchParams.set("targetLanguage", req.targetLanguage);
  if (req.sourceLanguage) {
    url.searchParams.set("sourceLanguage", req.sourceLanguage);
  }

  const form = new FormData();
  form.append(
    "document",
    new Blob([req.document.data], { type: req.document.contentType }),
    req.document.filename
  );
  if (req.glossary) {
    form.append(
      "glossary",
      new Blob([req.glossary.data], { type: req.glossary.contentType }),
      req.glossary.filename
    );
  }

  const headers: Record<string, string> = {
    "Ocp-Apim-Subscription-Key": config.key,
  };
  if (config.region) {
    headers["Ocp-Apim-Subscription-Region"] = config.region;
  }

  const response = await fetch(url, { method: "POST", headers, body: form });

  if (!response.ok) {
    const detail = await safeReadText(response);
    throw new TranslatorApiError(response.status, detail);
  }

  const arrayBuffer = await response.arrayBuffer();
  return {
    data: Buffer.from(arrayBuffer),
    contentType:
      response.headers.get("content-type") || req.document.contentType,
    filename: deriveFilename(response, req),
  };
}

export class TranslatorApiError extends Error {
  constructor(public statusCode: number, public detail: string) {
    super(`Translator API returned ${statusCode}: ${detail}`);
    this.name = "TranslatorApiError";
  }
}

async function safeReadText(response: Response): Promise<string> {
  try {
    return await response.text();
  } catch {
    return "<no response body>";
  }
}

function deriveFilename(response: Response, req: TranslateRequest): string {
  const disposition = response.headers.get("content-disposition");
  const match = disposition?.match(/filename\*?=(?:UTF-8''|")?([^";]+)/i);
  if (match?.[1]) {
    return decodeURIComponent(match[1].replace(/"$/, ""));
  }
  const dot = req.document.filename.lastIndexOf(".");
  const base = dot === -1 ? req.document.filename : req.document.filename.slice(0, dot);
  const ext = dot === -1 ? "" : req.document.filename.slice(dot);
  return `${base}.${req.targetLanguage}${ext}`;
}
