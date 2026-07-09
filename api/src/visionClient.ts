import { VisionConfig } from "./config";

export interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface OcrLine {
  text: string;
  box: BoundingBox;
}

interface PolygonPoint {
  x: number;
  y: number;
}

interface VisionReadLine {
  text: string;
  boundingPolygon: PolygonPoint[];
}

interface VisionReadBlock {
  lines: VisionReadLine[];
}

interface VisionAnalyzeResponse {
  readResult?: { blocks?: VisionReadBlock[] };
}

/**
 * Runs OCR on a single image with Azure AI Vision Image Analysis 4.0 (read feature)
 * and returns the recognised lines with pixel bounding boxes.
 */
export async function ocrImage(
  config: VisionConfig,
  image: Buffer
): Promise<OcrLine[]> {
  const url = new URL(`${config.endpoint}/computervision/imageanalysis:analyze`);
  url.searchParams.set("api-version", "2024-02-01");
  url.searchParams.set("features", "read");

  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Ocp-Apim-Subscription-Key": config.key,
      "Content-Type": "application/octet-stream",
    },
    body: new Uint8Array(image),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => "<no body>");
    throw new Error(`Vision OCR failed (${response.status}): ${detail}`);
  }

  const json = (await response.json()) as VisionAnalyzeResponse;
  const blocks = json.readResult?.blocks ?? [];
  const lines: OcrLine[] = [];
  for (const block of blocks) {
    for (const line of block.lines ?? []) {
      if (line.text && line.boundingPolygon?.length) {
        lines.push({ text: line.text, box: polygonToBox(line.boundingPolygon) });
      }
    }
  }
  return lines;
}

export function polygonToBox(points: PolygonPoint[]): BoundingBox {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  return {
    x: minX,
    y: minY,
    width: Math.max(...xs) - minX,
    height: Math.max(...ys) - minY,
  };
}
