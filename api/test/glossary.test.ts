import { test } from "node:test";
import assert from "node:assert/strict";
import { parseGlossary } from "../src/glossary";

test("parses CSV and skips the header row", () => {
  const entries = parseGlossary("source_term,target_term\nCountermeasure,対策\nKaizen,改善\n");
  assert.deepEqual(entries, [
    { source: "Countermeasure", target: "対策" },
    { source: "Kaizen", target: "改善" },
  ]);
});

test("parses TSV without a header", () => {
  const entries = parseGlossary("Root Cause\t真因");
  assert.deepEqual(entries, [{ source: "Root Cause", target: "真因" }]);
});

test("honours quoted fields containing commas", () => {
  const entries = parseGlossary('"Toyota, Boshoku","トヨタ紡織"');
  assert.deepEqual(entries, [{ source: "Toyota, Boshoku", target: "トヨタ紡織" }]);
});

test("ignores blank and malformed lines", () => {
  const entries = parseGlossary("\nOnlyOneField\nA,B\n\n");
  assert.deepEqual(entries, [{ source: "A", target: "B" }]);
});
