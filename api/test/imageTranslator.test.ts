import { test } from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { unzipSync, zipSync } from "fflate";
import {
  buildOverlaySvg,
  overlayTranslations,
  translateImagesInXlsx,
} from "../src/imageTranslator";
import { polygonToBox } from "../src/visionClient";

async function whitePng(width: number, height: number): Promise<Buffer> {
  return sharp({
    create: { width, height, channels: 3, background: "#ffffff" },
  })
    .png()
    .toBuffer();
}

test("polygonToBox derives min-x/min-y and width/height", () => {
  const box = polygonToBox([
    { x: 10, y: 20 },
    { x: 110, y: 22 },
    { x: 112, y: 60 },
    { x: 9, y: 58 },
  ]);
  assert.equal(box.x, 9);
  assert.equal(box.y, 20);
  assert.equal(box.width, 103);
  assert.equal(box.height, 40);
});

test("buildOverlaySvg draws a rect + text per item and skips zero-area boxes", () => {
  const svg = buildOverlaySvg(200, 100, [
    { box: { x: 10, y: 10, width: 80, height: 20 }, text: "Bonjour" },
    { box: { x: 0, y: 0, width: 0, height: 0 }, text: "skip me" },
  ]);
  assert.equal((svg.match(/<rect /g) || []).length, 1);
  assert.equal((svg.match(/<text /g) || []).length, 1);
  assert.ok(svg.includes("Bonjour"));
});

test("overlayTranslations keeps image dimensions and format", async () => {
  const base = await whitePng(200, 100);
  const out = await overlayTranslations(base, [
    { box: { x: 10, y: 40, width: 120, height: 24 }, text: "Hello" },
  ]);
  const meta = await sharp(out).metadata();
  assert.equal(meta.width, 200);
  assert.equal(meta.height, 100);
  assert.equal(meta.format, "png");
});

test("translateImagesInXlsx OCRs, translates and rewrites embedded images", async () => {
  const original = await whitePng(160, 60);
  const xlsx = Buffer.from(
    zipSync({
      "[Content_Types].xml": new TextEncoder().encode("<Types/>"),
      "xl/media/image1.png": new Uint8Array(original),
      "xl/worksheets/sheet1.xml": new TextEncoder().encode("<worksheet/>"),
    })
  );

  let ocrCalls = 0;
  let translateCalls = 0;
  const result = await translateImagesInXlsx(xlsx, {
    ocr: async () => {
      ocrCalls++;
      return [{ text: "Hello", box: { x: 10, y: 10, width: 100, height: 24 } }];
    },
    translate: async (texts) => {
      translateCalls++;
      assert.deepEqual(texts, ["Hello"]);
      return ["Bonjour"];
    },
  });

  assert.equal(ocrCalls, 1);
  assert.equal(translateCalls, 1);
  assert.equal(result.imagesProcessed, 1);
  assert.equal(result.linesTranslated, 1);

  const files = unzipSync(new Uint8Array(result.buffer));
  assert.ok(files["xl/media/image1.png"]);
  assert.ok(files["xl/worksheets/sheet1.xml"]);
  // The image was re-rendered, so its bytes changed.
  assert.notEqual(
    Buffer.from(files["xl/media/image1.png"]).toString("base64"),
    original.toString("base64")
  );
});

test("translateImagesInXlsx leaves images with no OCR text untouched", async () => {
  const original = await whitePng(80, 40);
  const xlsx = Buffer.from(zipSync({ "xl/media/image1.png": new Uint8Array(original) }));
  const result = await translateImagesInXlsx(xlsx, {
    ocr: async () => [],
    translate: async () => {
      throw new Error("translate should not be called");
    },
  });
  assert.equal(result.imagesProcessed, 0);
  const files = unzipSync(new Uint8Array(result.buffer));
  assert.equal(
    Buffer.from(files["xl/media/image1.png"]).toString("base64"),
    original.toString("base64")
  );
});
