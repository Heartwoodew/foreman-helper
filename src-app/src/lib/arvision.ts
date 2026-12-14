/**
 * On-device look at one camera frame.
 * There is no small, licence-clean model trained on stormwater pits and pipes,
 * so this is classical vision: a dark opening for a pit or grate, and a long
 * straight edge for a pipe in the trench. It runs on a small frame, a few times
 * a second, and does not need a network.
 */

export type Frame = { width: number; height: number; data: Uint8ClampedArray };

export type VisionHit = {
  kind: 'pit' | 'grate' | 'pipe';
  shape: 'box' | 'round' | 'line';
  x: number;
  y: number;
  x2?: number;
  y2?: number;
  confidence: number;
};

const WORK_WIDTH = 160;

export function frameFromRgba(width: number, height: number, data: Uint8ClampedArray): Frame {
  return { width, height, data };
}

/** Shrink a camera frame so the detector stays light on a mid-range phone. */
export function downscaleFrame(source: Frame, maxWidth = WORK_WIDTH): Frame {
  if (source.width <= maxWidth) return source;
  const width = maxWidth;
  const height = Math.max(1, Math.round((source.height * maxWidth) / source.width));
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    const sy = Math.min(source.height - 1, Math.floor((y * source.height) / height));
    for (let x = 0; x < width; x += 1) {
      const sx = Math.min(source.width - 1, Math.floor((x * source.width) / width));
      const from = (sy * source.width + sx) * 4;
      const to = (y * width + x) * 4;
      data[to] = source.data[from];
      data[to + 1] = source.data[from + 1];
      data[to + 2] = source.data[from + 2];
      data[to + 3] = 255;
    }
  }
  return { width, height, data };
}

export function detectSiteFeatures(source: Frame): VisionHit[] {
  const frame = downscaleFrame(source);
  const gray = grayscale(frame);
  const pits = findOpenings(frame, gray);
  const pipes = findPipeRuns(frame, gray);
  return [...pits, ...pipes].sort((a, b) => b.confidence - a.confidence).slice(0, 6);
}

function grayscale(frame: Frame): Float32Array {
  const gray = new Float32Array(frame.width * frame.height);
  const { data } = frame;
  for (let index = 0; index < gray.length; index += 1) {
    const pixel = index * 4;
    gray[index] = data[pixel] * 0.3 + data[pixel + 1] * 0.59 + data[pixel + 2] * 0.11;
  }
  return gray;
}

function findOpenings(frame: Frame, gray: Float32Array): VisionHit[] {
  const { width, height } = frame;
  let sum = 0;
  let count = 0;
  const top = Math.floor(height * 0.28);
  for (let y = top; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      sum += gray[y * width + x];
      count += 1;
    }
  }
  const mean = count > 0 ? sum / count : 128;
  const dark = new Uint8Array(width * height);
  for (let y = top; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const value = gray[y * width + x];
      if (value < mean * 0.62 && value < 110) dark[y * width + x] = 1;
    }
  }
  const seen = new Uint8Array(width * height);
  const hits: VisionHit[] = [];
  const stack: number[] = [];
  for (let start = top * width; start < dark.length; start += 1) {
    if (!dark[start] || seen[start]) continue;
    stack.push(start);
    seen[start] = 1;
    let size = 0;
    let sumX = 0;
    let sumY = 0;
    let minX = width;
    let minY = height;
    let maxX = 0;
    let maxY = 0;
    let ink = 0;
    while (stack.length > 0) {
      const index = stack.pop() as number;
      const x = index % width;
      const y = Math.floor(index / width);
      size += 1;
      sumX += x;
      sumY += y;
      ink += gray[index];
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
      if (x > 0 && dark[index - 1] && !seen[index - 1]) {
        seen[index - 1] = 1;
        stack.push(index - 1);
      }
      if (x + 1 < width && dark[index + 1] && !seen[index + 1]) {
        seen[index + 1] = 1;
        stack.push(index + 1);
      }
      if (y > top && dark[index - width] && !seen[index - width]) {
        seen[index - width] = 1;
        stack.push(index - width);
      }
      if (y + 1 < height && dark[index + width] && !seen[index + width]) {
        seen[index + width] = 1;
        stack.push(index + width);
      }
    }
    const boxW = maxX - minX + 1;
    const boxH = maxY - minY + 1;
    const area = boxW * boxH;
    const frameArea = width * height;
    if (size < 40 || area > frameArea * 0.45 || boxW < 6 || boxH < 6) continue;
    const aspect = boxW / boxH;
    if (aspect < 0.35 || aspect > 2.8) continue;
    const fill = size / area;
    if (fill < 0.28) continue;
    const centre = ink / size;
    const surround = ringMean(gray, width, height, minX, minY, maxX, maxY);
    const contrast = surround - centre;
    if (contrast < 18) continue;
    const round = aspect > 0.75 && aspect < 1.35 && fill > 0.55;
    const grate = grateScore(gray, width, minX, minY, maxX, maxY);
    const confidence = Math.max(0, Math.min(1, (contrast / 80) * 0.7 + fill * 0.3));
    hits.push({
      kind: grate > 0.35 ? 'grate' : 'pit',
      shape: round ? 'round' : 'box',
      x: sumX / size,
      y: sumY / size,
      confidence: grate > 0.35 ? Math.min(1, confidence + 0.1) : confidence,
    });
  }
  return hits.sort((a, b) => b.confidence - a.confidence).slice(0, 3);
}

function ringMean(gray: Float32Array, width: number, height: number, minX: number, minY: number, maxX: number, maxY: number): number {
  const pad = 3;
  let sum = 0;
  let count = 0;
  const x0 = Math.max(0, minX - pad);
  const y0 = Math.max(0, minY - pad);
  const x1 = Math.min(width - 1, maxX + pad);
  const y1 = Math.min(height - 1, maxY + pad);
  for (let y = y0; y <= y1; y += 1) {
    for (let x = x0; x <= x1; x += 1) {
      if (x >= minX && x <= maxX && y >= minY && y <= maxY) continue;
      sum += gray[y * width + x];
      count += 1;
    }
  }
  return count > 0 ? sum / count : 0;
}

/** A grate is a patch of repeating light and dark bars. */
function grateScore(gray: Float32Array, width: number, minX: number, minY: number, maxX: number, maxY: number): number {
  let flips = 0;
  let steps = 0;
  const midY = Math.floor((minY + maxY) / 2);
  let previous = gray[midY * width + minX] < 100;
  for (let x = minX + 1; x <= maxX; x += 1) {
    const dark = gray[midY * width + x] < 100;
    if (dark !== previous) flips += 1;
    previous = dark;
    steps += 1;
  }
  return steps > 8 ? flips / steps : 0;
}

function findPipeRuns(frame: Frame, gray: Float32Array): VisionHit[] {
  const { width, height } = frame;
  const mag = new Float32Array(width * height);
  const edge: number[] = [];
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const index = y * width + x;
      const gx = gray[index + 1] - gray[index - 1];
      const gy = gray[index + width] - gray[index - width];
      const strength = Math.hypot(gx, gy);
      mag[index] = strength;
      if (strength > 40 && y > height * 0.3) edge.push(index);
    }
  }
  if (edge.length < 30) return [];
  const steps = 60;
  const rhoStep = 2;
  const maxRho = Math.hypot(width, height);
  const rhoBins = Math.ceil((maxRho * 2) / rhoStep) + 1;
  const votes = new Uint16Array(steps * rhoBins);
  const cos = new Float32Array(steps);
  const sin = new Float32Array(steps);
  for (let theta = 0; theta < steps; theta += 1) {
    const angle = (theta * Math.PI) / steps;
    cos[theta] = Math.cos(angle);
    sin[theta] = Math.sin(angle);
  }
  for (const index of edge) {
    const x = index % width;
    const y = Math.floor(index / width);
    for (let theta = 0; theta < steps; theta += 1) {
      const rho = x * cos[theta] + y * sin[theta];
      const bin = Math.round((rho + maxRho) / rhoStep);
      if (bin >= 0 && bin < rhoBins) votes[theta * rhoBins + bin] += 1;
    }
  }
  const peaks: { theta: number; rho: number; score: number }[] = [];
  for (let theta = 0; theta < steps; theta += 1) {
    for (let bin = 0; bin < rhoBins; bin += 1) {
      const score = votes[theta * rhoBins + bin];
      if (score < 28) continue;
      peaks.push({ theta, rho: bin * rhoStep - maxRho, score });
    }
  }
  peaks.sort((a, b) => b.score - a.score);
  const kept: { theta: number; rho: number; score: number }[] = [];
  for (const peak of peaks) {
    if (kept.length >= 2) break;
    if (kept.some((item) => Math.abs(item.theta - peak.theta) < 4 && Math.abs(item.rho - peak.rho) < 8)) continue;
    kept.push(peak);
  }
  const hits: VisionHit[] = [];
  for (const line of kept) {
    const angle = (line.theta * Math.PI) / steps;
    const alongX = -Math.sin(angle);
    const alongY = Math.cos(angle);
    let minT = Infinity;
    let maxT = -Infinity;
    let support = 0;
    for (const index of edge) {
      const x = index % width;
      const y = Math.floor(index / width);
      const rho = x * Math.cos(angle) + y * Math.sin(angle);
      if (Math.abs(rho - line.rho) > 2.5) continue;
      const t = x * alongX + y * alongY;
      if (t < minT) minT = t;
      if (t > maxT) maxT = t;
      support += 1;
    }
    if (support < 24 || maxT - minT < width * 0.18) continue;
    const originX = line.rho * Math.cos(angle);
    const originY = line.rho * Math.sin(angle);
    hits.push({
      kind: 'pipe',
      shape: 'line',
      x: originX + alongX * minT,
      y: originY + alongY * minT,
      x2: originX + alongX * maxT,
      y2: originY + alongY * maxT,
      confidence: Math.max(0, Math.min(1, support / 120)),
    });
  }
  return hits;
}
