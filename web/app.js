// API base. When served through the Static Web Apps CLI (`swa start`), "/api"
// is proxied to the Functions host. Override with window.API_BASE if needed.
const API_BASE = window.API_BASE || "/api";

const form = document.getElementById("translate-form");
const sourceSelect = document.getElementById("sourceLanguage");
const targetSelect = document.getElementById("targetLanguage");
const submitBtn = document.getElementById("submit");
const statusEl = document.getElementById("status");

const FALLBACK_LANGUAGES = [
  { code: "ja", name: "Japanese" },
  { code: "en", name: "English" },
  { code: "es", name: "Spanish" },
  { code: "pt", name: "Portuguese" },
  { code: "uk", name: "Ukrainian" },
  { code: "ru", name: "Russian" },
  { code: "fr", name: "French" },
];

function setStatus(message, kind = "") {
  statusEl.className = `status ${kind}`.trim();
  statusEl.innerHTML =
    kind === "loading" ? `<span class="spinner"></span>${message}` : message;
}

function populateLanguages(languages) {
  for (const lang of languages) {
    const label = `${lang.name} (${lang.code})`;
    sourceSelect.add(new Option(label, lang.code));
    targetSelect.add(new Option(label, lang.code));
  }
  targetSelect.value = "en";
}

async function loadLanguages() {
  try {
    const res = await fetch(`${API_BASE}/languages`);
    if (!res.ok) throw new Error(String(res.status));
    const data = await res.json();
    populateLanguages(data.languages || FALLBACK_LANGUAGES);
  } catch {
    populateLanguages(FALLBACK_LANGUAGES);
  }
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function filenameFromResponse(res, fallback) {
  const disposition = res.headers.get("content-disposition") || "";
  const match = disposition.match(/filename\*?=(?:UTF-8''|")?([^";]+)/i);
  if (match && match[1]) {
    try {
      return decodeURIComponent(match[1].replace(/"$/, ""));
    } catch {
      return match[1].replace(/"$/, "");
    }
  }
  return fallback;
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  const documentFile = document.getElementById("document").files[0];
  const glossaryFile = document.getElementById("glossary").files[0];
  const source = sourceSelect.value;
  const target = targetSelect.value;

  if (!documentFile) {
    setStatus("Please choose a document to translate.", "error");
    return;
  }
  if (source && source === target) {
    setStatus("Source and target languages must be different.", "error");
    return;
  }

  const translateImages = document.getElementById("translateImages").checked;

  const body = new FormData();
  body.append("document", documentFile);
  body.append("targetLanguage", target);
  if (source) body.append("sourceLanguage", source);
  if (glossaryFile) body.append("glossary", glossaryFile);
  body.append("translateImages", translateImages ? "true" : "false");

  submitBtn.disabled = true;
  setStatus("Translating… this can take a moment for large files.", "loading");

  try {
    const res = await fetch(`${API_BASE}/translate`, { method: "POST", body });
    if (!res.ok) {
      let detail = `HTTP ${res.status}`;
      try {
        const err = await res.json();
        detail = err.detail || err.error || detail;
      } catch {
        /* non-JSON error */
      }
      throw new Error(detail);
    }

    const blob = await res.blob();
    const dot = documentFile.name.lastIndexOf(".");
    const base = dot === -1 ? documentFile.name : documentFile.name.slice(0, dot);
    const ext = dot === -1 ? "" : documentFile.name.slice(dot);
    const fallback = `${base}.${target}${ext}`;
    triggerDownload(blob, filenameFromResponse(res, fallback));
    setStatus("Done — your translated file has been downloaded.", "success");
  } catch (err) {
    setStatus(`Translation failed: ${err.message}`, "error");
  } finally {
    submitBtn.disabled = false;
  }
});

loadLanguages();
