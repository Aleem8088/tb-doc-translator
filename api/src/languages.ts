/**
 * Languages surfaced by the POC UI. Azure AI Translator supports 100+ languages
 * and any-to-any directions; this is the Toyota Boshoku priority set. Extend freely.
 */
export interface Language {
  code: string;
  name: string;
}

export const SUPPORTED_LANGUAGES: Language[] = [
  { code: "ja", name: "Japanese" },
  { code: "en", name: "English" },
  { code: "es", name: "Spanish" },
  { code: "pt", name: "Portuguese" },
  { code: "uk", name: "Ukrainian" },
  { code: "ru", name: "Russian" },
  { code: "fr", name: "French" },
  { code: "de", name: "German" },
  { code: "zh-Hans", name: "Chinese (Simplified)" },
  { code: "th", name: "Thai" },
  { code: "vi", name: "Vietnamese" },
];
