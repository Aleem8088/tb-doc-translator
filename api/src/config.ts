/**
 * Environment-driven configuration.
 *
 * Document translation (cells, shapes, text boxes, charts):
 *   TRANSLATOR_ENDPOINT     https://<your-resource>.cognitiveservices.azure.com
 *   TRANSLATOR_KEY          resource key (use Key Vault / Managed Identity in production)
 *   TRANSLATOR_REGION       resource region, e.g. "japaneast"
 *   TRANSLATOR_API_VERSION  sync document translation api-version (default 2024-05-01)
 *
 * Text translation (for OCR'd strings pulled out of images):
 *   TEXT_TRANSLATOR_ENDPOINT  default https://api.cognitive.microsofttranslator.com
 *
 * Image OCR (text baked into pictures):
 *   VISION_ENDPOINT   https://<your-vision-resource>.cognitiveservices.azure.com
 *   VISION_KEY        Azure AI Vision key (may be the same multi-service resource)
 *
 * Offline demo:
 *   MOCK_TRANSLATION=true  run the app end-to-end without any Azure resources
 *                          (documents pass through unchanged; image OCR is skipped)
 */
export interface TranslatorConfig {
  endpoint: string;
  key: string;
  region?: string;
  apiVersion: string;
}

export interface TextTranslatorConfig {
  endpoint: string;
  key: string;
  region?: string;
}

export interface VisionConfig {
  endpoint: string;
  key: string;
}

export function isMockMode(): boolean {
  return process.env.MOCK_TRANSLATION === "true";
}

export function getTranslatorConfig(): TranslatorConfig {
  const endpoint = process.env.TRANSLATOR_ENDPOINT;
  const key = process.env.TRANSLATOR_KEY;
  if (!endpoint || !key) {
    throw new Error(
      "Missing configuration: set TRANSLATOR_ENDPOINT and TRANSLATOR_KEY (or MOCK_TRANSLATION=true). See local.settings.json.sample."
    );
  }
  return {
    endpoint: endpoint.replace(/\/+$/, ""),
    key,
    region: process.env.TRANSLATOR_REGION,
    apiVersion: process.env.TRANSLATOR_API_VERSION || "2024-05-01",
  };
}

/** Text translation config. Falls back to the global Translator endpoint. */
export function getTextTranslatorConfig(): TextTranslatorConfig {
  const key = process.env.TRANSLATOR_KEY;
  if (!key) {
    throw new Error("Missing TRANSLATOR_KEY for text translation.");
  }
  return {
    endpoint: (
      process.env.TEXT_TRANSLATOR_ENDPOINT ||
      "https://api.cognitive.microsofttranslator.com"
    ).replace(/\/+$/, ""),
    key,
    region: process.env.TRANSLATOR_REGION,
  };
}

/** Vision (OCR) config. Returns null when not configured, so image translation is skipped. */
export function getVisionConfig(): VisionConfig | null {
  const endpoint = process.env.VISION_ENDPOINT;
  const key = process.env.VISION_KEY;
  if (!endpoint || !key) {
    return null;
  }
  return { endpoint: endpoint.replace(/\/+$/, ""), key };
}
