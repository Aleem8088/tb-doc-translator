# Document Translator — POC

Upload-based web tool that translates Office documents (Excel first) between any of the
supported languages, in any direction, with an optional shared glossary. It translates
**every text carrier** — cells, shapes, text boxes, charts (via Azure AI Translator
Document Translation) **and text baked into raster images** (via Azure AI Vision OCR +
overlay). Layout and formatting are preserved.

> Runs offline with `MOCK_TRANSLATION=true` (document passes through unchanged, images
> skipped) so you can exercise the upload → download flow without any Azure resources.

## Architecture

```
Browser (web/)  ──multipart──▶  Azure Function (api/)
  file + langs + glossary          POST /api/translate
  + "translate images"                    │
                                          ├─▶ Azure AI Translator (document:translate, sync)
                                          │      cells · shapes · text boxes · charts
                                          │
                                          └─▶ per embedded image (.xlsx only):
                                                 Azure AI Vision Read (OCR)
                                                 → Azure AI Translator Text API (+ glossary)
                                                 → overlay translated text (sharp)
                                                 → repackage the .xlsx (fflate)
       ◀──────────────── translated file ────────────────
```

- **web/** — static upload UI (vanilla HTML/JS/CSS; deploy to Azure Static Web Apps).
- **api/** — Azure Functions (Node 20 + TypeScript, v4 model).
  - `GET  /api/languages` — language list for the dropdowns.
  - `POST /api/translate` — form fields: `document`, `targetLanguage`, optional
    `sourceLanguage`, `glossary`, `translateImages` (`true`/`false`). Returns the file.

### Source modules (`api/src/`)

| Module | Responsibility |
|---|---|
| `functions/translate.ts` | HTTP handler; orchestrates document + image translation |
| `functions/languages.ts` | Serves the supported-language list |
| `translatorClient.ts` | Synchronous **Document Translation** call (multipart + glossary) |
| `visionClient.ts` | **Azure AI Vision** OCR (Read); polygon → bounding box |
| `textTranslator.ts` | **Text API** translation for OCR'd strings + glossary dynamic dictionary |
| `imageTranslator.ts` | Unzip `.xlsx` → OCR/translate/overlay images → rezip (sharp + fflate) |
| `glossary.ts` | Parse glossary CSV/TSV into term pairs |
| `config.ts` | Env-driven config (Translator, Text, Vision, mock) |

## Prerequisites

- Node.js 20+
- [Azure Functions Core Tools v4](https://learn.microsoft.com/azure/azure-functions/functions-run-local) (`func`)
- [Static Web Apps CLI](https://azure.github.io/static-web-apps-cli/) (`npm i -g @azure/static-web-apps-cli`) — recommended for local dev
- For real translation: an **Azure AI Translator** resource, and (for image text) an
  **Azure AI Vision** resource. A single multi-service Cognitive Services resource can back both.

## Configure

```bash
cd api
cp local.settings.json.sample local.settings.json
npm install
```

Set in `local.settings.json`:

| Setting | Purpose |
|---|---|
| `TRANSLATOR_ENDPOINT` / `TRANSLATOR_KEY` / `TRANSLATOR_REGION` | Document + text translation |
| `TEXT_TRANSLATOR_ENDPOINT` | Text API host (default `https://api.cognitive.microsofttranslator.com`) |
| `VISION_ENDPOINT` / `VISION_KEY` | Image OCR (omit to skip image translation) |
| `MOCK_TRANSLATION` | `true` to run offline with no Azure resources |

`*_ENDPOINT` values are custom domains like `https://<name>.cognitiveservices.azure.com`
(no trailing slash).

## Run locally

Recommended (single URL; proxies API + static site):

```bash
npm --prefix api run build
swa start --config-name tb-doc-translator
# open http://localhost:4280
```

Offline demo (no Azure keys needed):

```bash
# set "MOCK_TRANSLATION": "true" in api/local.settings.json, then:
npm --prefix api run build && swa start --config-name tb-doc-translator
```

Or run the pieces separately:

```bash
cd api && npm start                 # API on http://localhost:7071
npx serve web                       # static site; set window.API_BASE if not proxying
```

## Try it

1. Open the app, choose an `.xlsx` file.
2. Pick **From** (or Auto-detect) and **To** languages.
3. Optionally attach a glossary CSV (see `samples/glossary.en-ja.csv`).
4. Leave **"Also translate text baked into images"** checked to run the OCR pipeline.
5. Click **Translate** — the translated file downloads automatically.

## Test

```bash
cd api && npm test      # builds, then runs the node:test suite in dist/test
```

Covers glossary parsing, dynamic-dictionary markup, OCR polygon→box math, SVG overlay,
and the `.xlsx` unzip → overlay → rezip round-trip (Azure calls are mocked, so tests run
fully offline).

## Deploy (outline)

- **web/** → Azure Static Web Apps; **api/** → its linked Functions backend (or a standalone Function App).
- Store keys in **Key Vault**; use **Managed Identity** in production.
- Restrict access with **Microsoft Entra ID**; deploy in **Japan East** for data residency.

## Known limitations (POC)

- **Image overlay is best-effort.** Text is redrawn using `sans-serif`; Japanese/CJK
  rendering needs a CJK font installed where the Function runs (e.g. Noto Sans CJK).
  Font matching, text expansion, and busy backgrounds can reduce fidelity — the Phase 2
  "translation legend" fallback + review UI addresses this.
- Image translation currently targets `.xlsx` (`xl/media/*`). `.docx`/`.pptx` image parts
  are a straightforward extension of the same pipeline.
- Synchronous document translation is best for interactive single files; large batches
  should move to the async Document Translation + Durable Functions job pattern.

## Roadmap

- **Phase 1 (in this build):** image OCR + translate + overlay; glossary dynamic dictionary.
  Next: async job pattern (Durable Functions), Entra ID auth, Blob retention/purge.
- **Phase 2:** Azure Custom Translator model + phrase dictionary; image-legend fallback +
  review UI; Word/PowerPoint/PDF; cost dashboard.

See `TB-Azure-Document-Translator-Solution.md` (delivered separately) for the full design.
