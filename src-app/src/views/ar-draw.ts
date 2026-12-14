import type { OverlayItem } from '../lib/arview.ts';

const NEAR = '#2563eb';
const FAR = '#e85d04';

export function fitCanvas(canvas: HTMLCanvasElement, width: number, height: number): void {
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const nextW = Math.max(1, Math.round(width * ratio));
  const nextH = Math.max(1, Math.round(height * ratio));
  if (canvas.width !== nextW || canvas.height !== nextH) {
    canvas.width = nextW;
    canvas.height = nextH;
  }
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
}

export function drawOverlay(canvas: HTMLCanvasElement, items: OverlayItem[]): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const ratio = canvas.width / Math.max(1, Number.parseFloat(canvas.style.width) || canvas.width);
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  const width = canvas.width / ratio;
  const height = canvas.height / ratio;
  ctx.clearRect(0, 0, width, height);
  for (const item of items) {
    if (item.kind === 'run') drawRun(ctx, item.x1, item.y1, item.x2, item.y2, item.colour, item.width);
  }
  for (const item of items) {
    if (item.kind === 'foot') drawFoot(ctx, item.points);
  }
  for (const item of items) {
    if (item.kind === 'callout') drawCallout(ctx, item.x, item.y, item.text, width);
  }
  for (const item of items) {
    if (item.kind === 'pin') drawPin(ctx, item.x, item.y, item.text, item.tone === 'near' ? NEAR : FAR, width);
  }
}

/** A still stand-in when the screenshot harness has no camera. */
export function paintSiteBackdrop(ctx: CanvasRenderingContext2D, width: number, height: number, image: CanvasImageSource | null): void {
  if (image) {
    const source = image as HTMLImageElement;
    const sw = source.naturalWidth || width;
    const sh = source.naturalHeight || height;
    const scale = Math.max(width / sw, height / sh);
    const dw = sw * scale;
    const dh = sh * scale;
    ctx.drawImage(source, (width - dw) / 2, (height - dh) / 2, dw, dh);
    return;
  }
  const sky = ctx.createLinearGradient(0, 0, 0, height * 0.62);
  sky.addColorStop(0, '#6eb6e6');
  sky.addColorStop(1, '#d5ecf8');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  cloud(ctx, width * 0.22, height * 0.14, width * 0.16);
  cloud(ctx, width * 0.62, height * 0.1, width * 0.2);
  cloud(ctx, width * 0.84, height * 0.2, width * 0.12);
  const ground = ctx.createLinearGradient(0, height * 0.4, 0, height);
  ground.addColorStop(0, '#c9a36a');
  ground.addColorStop(0.45, '#a97445');
  ground.addColorStop(1, '#6e4324');
  ctx.fillStyle = ground;
  ctx.beginPath();
  ctx.moveTo(0, height * 0.58);
  ctx.quadraticCurveTo(width * 0.4, height * 0.42, width, height * 0.5);
  ctx.lineTo(width, height);
  ctx.lineTo(0, height);
  ctx.fill();
  ctx.fillStyle = '#5c3a22';
  ctx.beginPath();
  ctx.moveTo(width * 0.32, height);
  ctx.lineTo(width * 0.46, height * 0.52);
  ctx.lineTo(width * 0.6, height * 0.52);
  ctx.lineTo(width * 0.82, height);
  ctx.fill();
  ctx.fillStyle = 'rgba(90, 56, 30, 0.35)';
  for (let index = 0; index < 18; index += 1) {
    const x = ((index * 97) % width);
    const y = height * 0.55 + ((index * 53) % Math.max(1, height * 0.4));
    ctx.beginPath();
    ctx.ellipse(x, y, 10 + (index % 5) * 4, 4, 0.4, 0, Math.PI * 2);
    ctx.fill();
  }
}

function cloud(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number) {
  ctx.beginPath();
  ctx.ellipse(x, y, radius, radius * 0.45, 0, 0, Math.PI * 2);
  ctx.ellipse(x - radius * 0.45, y + radius * 0.08, radius * 0.55, radius * 0.32, 0, 0, Math.PI * 2);
  ctx.ellipse(x + radius * 0.4, y + radius * 0.05, radius * 0.5, radius * 0.3, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawRun(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, colour: string, width: number) {
  ctx.save();
  ctx.strokeStyle = colour;
  ctx.globalAlpha = 0.82;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.globalAlpha = 0.45;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = Math.max(1.5, width * 0.28);
  ctx.stroke();
  ctx.restore();
}

function drawFoot(ctx: CanvasRenderingContext2D, points: { x: number; y: number }[]) {
  if (points.length < 2) return;
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 7]);
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (const point of points.slice(1)) ctx.lineTo(point.x, point.y);
  ctx.closePath();
  ctx.stroke();
  ctx.restore();
}

function drawPin(ctx: CanvasRenderingContext2D, x: number, y: number, text: string, colour: string, width: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.shadowColor = 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = 6;
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(-7, -12);
  ctx.arc(0, -18, 10, Math.PI * 0.75, Math.PI * 2.25, false);
  ctx.closePath();
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(0, -18, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = '700 14px "Segoe UI", "Avenir Next", sans-serif';
  const padX = 8;
  const textWidth = ctx.measureText(text).width;
  let left = 14;
  if (x + left + textWidth + padX > width - 8) left = -18 - textWidth - padX;
  const top = -34;
  roundBox(ctx, left, top, textWidth + padX * 2, 24, 8);
  ctx.fillStyle = 'rgba(12, 18, 34, 0.78)';
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#fff';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, left + padX, top + 12);
  ctx.restore();
}

function drawCallout(ctx: CanvasRenderingContext2D, x: number, y: number, text: string, width: number) {
  ctx.save();
  ctx.font = '700 14px "Segoe UI", "Avenir Next", sans-serif';
  const textWidth = Math.min(ctx.measureText(text).width, width - 36);
  const boxW = textWidth + 20;
  const boxH = 30;
  let left = x - boxW / 2;
  left = Math.max(8, Math.min(left, width - boxW - 8));
  const top = y - boxH - 14;
  ctx.shadowColor = 'rgba(0,0,0,0.28)';
  ctx.shadowBlur = 10;
  ctx.fillStyle = '#ffffff';
  roundBox(ctx, left, top, boxW, boxH, 10);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(x - 6, top + boxH);
  ctx.lineTo(x + 6, top + boxH);
  ctx.lineTo(x, top + boxH + 8);
  ctx.closePath();
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#0c1222';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, left + 10, top + boxH / 2, textWidth);
  ctx.restore();
}

function roundBox(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}
