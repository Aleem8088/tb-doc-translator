import { test } from "node:test";
import assert from "node:assert/strict";
import { applyGlossaryMarkup } from "../src/textTranslator";

test("returns text unchanged when no glossary is supplied", () => {
  assert.equal(applyGlossaryMarkup("hello world"), "hello world");
});

test("wraps a glossary term in dynamic-dictionary markup", () => {
  const out = applyGlossaryMarkup("Apply the countermeasure", [
    { source: "countermeasure", target: "対策" },
  ]);
  assert.equal(
    out,
    'Apply the <mstrans:dictionary translation="対策">countermeasure</mstrans:dictionary>'
  );
});

test("prefers longer terms over their sub-words", () => {
  const out = applyGlossaryMarkup("Root Cause", [
    { source: "Root", target: "根" },
    { source: "Root Cause", target: "真因" },
  ]);
  assert.ok(out.includes('translation="真因"'));
  assert.ok(!out.includes('translation="根"'));
});

test("escapes quotes in the target term attribute", () => {
  const out = applyGlossaryMarkup("x", [{ source: "x", target: 'a"b' }]);
  assert.ok(out.includes("a&quot;b"));
});
