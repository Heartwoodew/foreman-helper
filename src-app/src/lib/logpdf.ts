import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage, type PDFPage } from 'pdf-lib';
import { sniffKind, type ExportDay, type ExportShot, type LogExportDoc, type ShotSlot, type SummaryFigure, type SummaryRow } from './logexport.ts';

/** A file the PDF can embed. Bytes for photos should already be resized. */
export type PdfAsset = {
  id: string;
  date: string;
  slot: ShotSlot;
  fileName: string;
  bytes: Uint8Array;
  type: string;
};

const PAGE_W = 595.28;
const PAGE_H = 841.89;
const MARGIN = 40;
const BAND = 36;
const BOTTOM = 42;
const CONTENT_W = PAGE_W - MARGIN * 2;
const LABEL_W = 112;

const INK = rgb(0.15, 0.11, 0.08);
const MUTED = rgb(0.38, 0.32, 0.26);
const RULE = rgb(0.62, 0.45, 0.26);
const BAND_COLOR = rgb(0.22, 0.16, 0.11);
const BOX = rgb(0.95, 0.92, 0.86);
const PAPER = rgb(0.985, 0.975, 0.96);
const WHITE = rgb(1, 1, 1);
const MISS = rgb(0.9, 0.86, 0.8);
const ISSUE = rgb(0.58, 0.28, 0.14);
const HEAD = rgb(0.9, 0.86, 0.78);

type Draw = {
  pdf: PDFDocument;
  font: PDFFont;
  bold: PDFFont;
  page: PDFPage;
  y: number;
  doc: LogExportDoc;
  pages: number;
};

export async function renderLogPdf(doc: LogExportDoc, assets: PdfAsset[]): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(pdfSafe(`${doc.mode === 'week' ? 'Weekly log' : 'Daily log'} ${doc.jobName} ${doc.rangeLabel}`));
  pdf.setAuthor(pdfSafe(doc.foreman));
  pdf.setCreator('Field Helper');
  pdf.setSubject(doc.mode === 'week' ? 'Weekly log' : 'Daily log');
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const ctx: Draw = { pdf, font, bold, page: pdf.addPage([PAGE_W, PAGE_H]), y: 0, doc, pages: 0 };
  openPage(ctx, false);
  drawSummary(ctx);
  const byKey = new Map(assets.map((asset) => [`${asset.date}:${asset.id}`, asset]));
  for (const day of doc.days) {
    await drawDay(ctx, day, byKey);
  }
  if (doc.days.length === 0) paragraph(ctx, 'No records in this range.', 11, font, INK);
  const pages = pdf.getPages();
  pages.forEach((page, index) => {
    const mark = `${index + 1} / ${pages.length}`;
    page.drawText(mark, {
      x: PAGE_W - MARGIN - font.widthOfTextAtSize(mark, 9),
      y: 20,
      size: 9,
      font,
      color: MUTED,
    });
    const foot = pdfSafe(`${doc.jobName}  |  ${doc.rangeLabel}`);
    page.drawText(foot, { x: MARGIN, y: 20, size: 8, font, color: MUTED });
  });
  return pdf.save();
}

function openPage(ctx: Draw, continued: boolean): void {
  ctx.pages += 1;
  if (ctx.pages > 80) throw new Error('This log is too long to export.');
  ctx.page = ctx.pages === 1 ? (ctx.pdf.getPages()[0] ?? ctx.page) : ctx.pdf.addPage([PAGE_W, PAGE_H]);
  ctx.page.drawRectangle({ x: 0, y: 0, width: PAGE_W, height: PAGE_H, color: PAPER });
  ctx.page.drawRectangle({ x: 0, y: PAGE_H - BAND, width: PAGE_W, height: BAND, color: BAND_COLOR });
  const kicker = ctx.doc.mode === 'week' ? 'WEEKLY LOG' : 'DAILY LOG';
  paint(ctx.page, kicker, MARGIN, PAGE_H - 24, 11, ctx.bold, WHITE);
  const brand = 'Field Helper';
  paint(ctx.page, brand, PAGE_W - MARGIN - ctx.bold.widthOfTextAtSize(brand, 11), PAGE_H - 24, 11, ctx.bold, WHITE);
  ctx.y = PAGE_H - BAND - 28;
  if (!continued) {
    paragraph(ctx, ctx.doc.jobName, 20, ctx.bold, INK);
    if (ctx.doc.jobNumber) paragraph(ctx, `Job number ${ctx.doc.jobNumber}`, 11, ctx.font, MUTED);
    paragraph(ctx, ctx.doc.rangeLabel, 12, ctx.font, INK);
    paragraph(ctx, `Foreman ${ctx.doc.foreman}`, 11, ctx.font, MUTED);
    rule(ctx);
    return;
  }
  paragraph(ctx, `${ctx.doc.jobName}  |  ${ctx.doc.rangeLabel}`, 10, ctx.font, MUTED);
}

function drawSummary(ctx: Draw): void {
  const summary = ctx.doc.summary;
  if (summary.figures.length === 0 && summary.rows.length === 0 && !summary.note) return;
  paint(ctx.page, 'Summary', MARGIN, ctx.y, 9, ctx.bold, MUTED);
  ctx.y -= 16;
  drawFigures(ctx, summary.figures);
  if (summary.note) paragraph(ctx, summary.note, 11, ctx.font, INK);
  if (summary.rows.length > 0) drawWeekTable(ctx, summary.rows);
  ctx.y -= 6;
}

function drawFigures(ctx: Draw, figures: SummaryFigure[]): void {
  if (figures.length === 0) return;
  const gap = 8;
  const boxW = (CONTENT_W - gap * (figures.length - 1)) / figures.length;
  const boxH = 52;
  ensure(ctx, boxH + 4);
  const top = ctx.y;
  figures.forEach((figure, index) => {
    const x = MARGIN + index * (boxW + gap);
    ctx.page.drawRectangle({ x, y: top - boxH, width: boxW, height: boxH, color: BOX });
    paint(ctx.page, figure.label, x + 8, top - 16, 8, ctx.bold, MUTED);
    const tone = figure.tone === 'issue' ? ISSUE : figure.tone === 'muted' ? MUTED : INK;
    paint(ctx.page, figure.value, x + 8, top - 38, 16, ctx.bold, tone);
  });
  ctx.y = top - boxH - 18;
}

function drawWeekTable(ctx: Draw, rows: SummaryRow[]): void {
  const columns: { title: string; width: number; key: keyof SummaryRow; issue?: boolean }[] = [
    { title: 'Day', width: 64, key: 'day' },
    { title: 'Crew', width: 102, key: 'crew' },
    { title: 'Plant', width: 88, key: 'plant' },
    { title: 'Work', width: 124, key: 'work' },
    { title: 'Weather', width: 62, key: 'weather' },
    { title: 'Issues', width: 0, key: 'issues', issue: true },
  ];
  const used = columns.reduce((sum, column) => sum + column.width, 0);
  columns[5].width = CONTENT_W - used;
  const drawHeader = () => {
    const headerH = 20;
    ensure(ctx, headerH + 24);
    const top = ctx.y;
    ctx.page.drawRectangle({ x: MARGIN, y: top - headerH, width: CONTENT_W, height: headerH, color: HEAD });
    let x = MARGIN;
    for (const column of columns) {
      paint(ctx.page, column.title, x + 4, top - 13, 8, ctx.bold, MUTED);
      x += column.width;
    }
    ctx.y = top - headerH;
  };
  drawHeader();
  rows.forEach((rowItem, index) => {
    const cells = columns.map((column) => {
      const raw = column.key === 'hasIssue' ? '' : String(rowItem[column.key] || (column.issue ? 'None' : '—'));
      return wrap(pdfSafe(raw), ctx.font, 8, Math.max(12, column.width - 8));
    });
    const lineCount = Math.max(...cells.map((lines) => lines.length), 1);
    const rowH = lineCount * 12 + 12;
    if (ctx.y - rowH < BOTTOM) {
      openPage(ctx, true);
      drawHeader();
    }
    const top = ctx.y;
    if (index % 2 === 1) {
      ctx.page.drawRectangle({ x: MARGIN, y: top - rowH, width: CONTENT_W, height: rowH, color: rgb(1, 0.99, 0.97) });
    }
    let x = MARGIN;
    columns.forEach((column, columnIndex) => {
      const color = column.issue ? (rowItem.hasIssue ? ISSUE : MUTED) : INK;
      cells[columnIndex]?.forEach((line, lineIndex) => {
        paint(ctx.page, line, x + 4, top - 14 - lineIndex * 12, 8, ctx.font, color);
      });
      x += column.width;
    });
    ctx.page.drawLine({
      start: { x: MARGIN, y: top - rowH },
      end: { x: MARGIN + CONTENT_W, y: top - rowH },
      thickness: 0.4,
      color: RULE,
    });
    ctx.y = top - rowH;
  });
  ctx.y -= 18;
}

async function drawDay(ctx: Draw, day: ExportDay, assets: Map<string, PdfAsset>): Promise<void> {
  ensure(ctx, 40);
  ctx.y -= 6;
  ctx.page.drawRectangle({ x: MARGIN, y: ctx.y - 6, width: CONTENT_W, height: 22, color: BAND_COLOR });
  paint(ctx.page, pdfSafe(day.title).toUpperCase(), MARGIN + 10, ctx.y, 11, ctx.bold, WHITE);
  ctx.y -= 28;
  if (!day.worked) {
    paragraph(ctx, 'No records for this day.', 11, ctx.font, INK);
    return;
  }
  row(ctx, 'Weather', day.weather);
  row(ctx, 'Hours', day.hours);
  row(ctx, 'Crew', day.crew);
  row(ctx, 'Plant', day.plant);
  row(ctx, 'Work', day.work);
  row(ctx, 'Pits and lines', day.pits.join(', '));
  row(ctx, 'Notes', day.notes);
  row(ctx, 'Issues', day.issues.join('; '), 'issue');
  row(ctx, 'Deliveries', day.deliveries);
  row(ctx, 'Visitors', day.visitors);
  row(ctx, 'Also recorded', day.also);
  await drawShots(ctx, day, assets, 'photo', 'Photos');
  const documents = day.shots.filter((shot) => shot.slot !== 'photo');
  if (documents.length === 0) return;
  heading(ctx, 'Documents');
  for (const slot of ['prestart', 'costing', 'other'] as const) {
    const group = documents.filter((shot) => shot.slot === slot);
    if (group.length === 0) continue;
    const onlyPdf = group.every((shot) => {
      const asset = assets.get(`${day.date}:${shot.id}`);
      return asset ? sniffKind(asset.type, asset.bytes) === 'pdf' : false;
    });
    if (!onlyPdf) paragraph(ctx, slotTitle(slot), 11, ctx.bold, INK);
    for (const shot of group) {
      await drawDocument(ctx, shot, assets.get(`${day.date}:${shot.id}`));
    }
  }
}

async function drawShots(ctx: Draw, day: ExportDay, assets: Map<string, PdfAsset>, slot: ShotSlot, title: string): Promise<void> {
  const shots = day.shots.filter((shot) => shot.slot === slot);
  if (shots.length === 0) return;
  ensure(ctx, 250);
  heading(ctx, title);
  const colW = (CONTENT_W - 14) / 2;
  for (let index = 0; index < shots.length; index += 2) {
    const pair = [shots[index], shots[index + 1]].filter((shot): shot is ExportShot => Boolean(shot));
    await drawPhotoRow(ctx, day, pair, assets, pair.length === 1 ? CONTENT_W : colW);
  }
}

async function drawPhotoRow(ctx: Draw, day: ExportDay, pair: ExportShot[], assets: Map<string, PdfAsset>, colW: number): Promise<void> {
  const prepared = await Promise.all(pair.map(async (shot) => prepareImage(ctx, assets.get(`${day.date}:${shot.id}`))));
  const maxImage = pair.length === 1 ? 220 : 150;
  const scales = prepared.map((item) => (item.image ? fit(item.image.width, item.image.height, colW, maxImage) : { width: colW, height: 72 }));
  const captions = pair.map((shot) => shotCaption(shot, colW - 4, ctx.font));
  const captionH = Math.max(...captions.map((lines) => lines.length * 11), 11);
  const imageH = Math.max(...scales.map((scale) => scale.height));
  const rowH = imageH + 8 + captionH + 8;
  ensure(ctx, Math.min(rowH, PAGE_H - BAND - BOTTOM - 30));
  pair.forEach((_shot, index) => {
    const x = MARGIN + index * (colW + 14);
    const image = prepared[index]?.image;
    const scale = scales[index] ?? { width: colW, height: 72 };
    const top = ctx.y;
    if (image) {
      ctx.page.drawImage(image, { x, y: top - scale.height, width: scale.width, height: scale.height });
    } else {
      ctx.page.drawRectangle({ x, y: top - scale.height, width: colW, height: scale.height, color: MISS });
      paint(ctx.page, 'Not on this phone', x + 8, top - 24, 9, ctx.font, MUTED);
    }
    captions[index]?.forEach((line, lineIndex) => {
      paint(ctx.page, line, x, top - scale.height - 14 - lineIndex * 11, 8, ctx.font, MUTED);
    });
  });
  ctx.y -= rowH;
}

async function drawDocument(ctx: Draw, shot: ExportShot, asset: PdfAsset | undefined): Promise<void> {
  const caption = shotCaption(shot, CONTENT_W, ctx.font);
  if (!asset || asset.bytes.byteLength === 0) {
    paragraph(ctx, 'Not on this phone', 10, ctx.font, MUTED);
    caption.forEach((line) => paragraph(ctx, line, 8, ctx.font, MUTED));
    return;
  }
  const kind = sniffKind(asset.type, asset.bytes);
  if (kind === 'jpeg' || kind === 'png') {
    const image = await prepareImage(ctx, asset);
    if (!image.image) {
      paragraph(ctx, `${asset.fileName} could not be embedded.`, 10, ctx.font, MUTED);
      return;
    }
    const scale = fit(image.image.width, image.image.height, CONTENT_W, 240);
    ensure(ctx, scale.height + 12 + caption.length * 11);
    ctx.page.drawImage(image.image, { x: MARGIN, y: ctx.y - scale.height, width: scale.width, height: scale.height });
    ctx.y -= scale.height + 12;
    caption.forEach((line) => paragraph(ctx, line, 8, ctx.font, MUTED));
    return;
  }
  if (kind === 'pdf') {
    try {
      const src = await PDFDocument.load(asset.bytes, { ignoreEncryption: true });
      const total = src.getPageCount();
      let embeddedAny = false;
      for (let index = 0; index < total; index += 1) {
        const sourcePage = src.getPage(index);
        if (!pageHasContents(sourcePage)) continue;
        embeddedAny = true;
        const embedded = await ctx.pdf.embedPage(sourcePage);
        openPage(ctx, true);
        paragraph(ctx, pdfSafe(`${slotTitle(shot.slot)}  |  ${asset.fileName}  |  page ${index + 1} of ${total}`), 10, ctx.bold, INK);
        if (index === 0) caption.forEach((line) => paragraph(ctx, line, 8, ctx.font, MUTED));
        const availableH = Math.max(80, ctx.y - BOTTOM);
        const scale = fit(embedded.width, embedded.height, CONTENT_W, availableH);
        ctx.page.drawPage(embedded, {
          x: MARGIN,
          y: ctx.y - scale.height,
          width: scale.width,
          height: scale.height,
        });
        ctx.y = BOTTOM;
      }
      if (!embeddedAny) paragraph(ctx, `${asset.fileName} had no pages that could be embedded.`, 10, ctx.font, MUTED);
      return;
    } catch {
      paragraph(ctx, `${asset.fileName} is listed and is in the zip when you include one. It could not be embedded.`, 10, ctx.font, MUTED);
      return;
    }
  }
  paragraph(ctx, `${asset.fileName} is attached as a file${asset.type ? ` (${asset.type})` : ''}.`, 10, ctx.font, INK);
  caption.forEach((line) => paragraph(ctx, line, 8, ctx.font, MUTED));
}

async function prepareImage(ctx: Draw, asset: PdfAsset | undefined): Promise<{ image: PDFImage | null }> {
  if (!asset || asset.bytes.byteLength === 0) return { image: null };
  const kind = sniffKind(asset.type, asset.bytes);
  try {
    if (kind === 'jpeg') return { image: await ctx.pdf.embedJpg(asset.bytes) };
    if (kind === 'png') return { image: await ctx.pdf.embedPng(asset.bytes) };
  } catch {
    return { image: null };
  }
  return { image: null };
}

function shotCaption(shot: ExportShot, width: number, font: PDFFont): string[] {
  const lines: string[] = [];
  if (shot.caption) lines.push(...wrap(pdfSafe(shot.caption), font, 8, width).slice(0, 2));
  lines.push(pdfSafe(shot.time));
  if (shot.feature) lines.push(...wrap(pdfSafe(shot.feature), font, 8, width).slice(0, 2));
  return lines;
}

function slotTitle(slot: ShotSlot): string {
  if (slot === 'prestart') return 'Prestart';
  if (slot === 'costing') return 'Daily costing diary';
  if (slot === 'photo') return 'Photos';
  return 'Other records';
}

function row(ctx: Draw, label: string, value: string | string[], tone: 'plain' | 'issue' = 'plain'): void {
  const source = Array.isArray(value) ? value : value.split('\n');
  const lines = source.flatMap((item) => wrap(pdfSafe(item), ctx.font, 11, CONTENT_W - LABEL_W - 8)).filter(Boolean);
  if (lines.length === 0) return;
  const leading = 16;
  const color = tone === 'issue' ? ISSUE : INK;
  if (lines.length * leading < 180) ensure(ctx, lines.length * leading);
  lines.forEach((line, index) => {
    ensure(ctx, leading);
    if (index === 0) paint(ctx.page, label, MARGIN, ctx.y, 9, ctx.bold, MUTED);
    paint(ctx.page, line, MARGIN + LABEL_W, ctx.y, 11, ctx.font, color);
    ctx.y -= leading;
  });
  ctx.y -= 6;
}

function heading(ctx: Draw, label: string): void {
  ensure(ctx, 28);
  ctx.y -= 6;
  paint(ctx.page, label, MARGIN, ctx.y, 12, ctx.bold, INK);
  ctx.y -= 5;
  ctx.page.drawLine({
    start: { x: MARGIN, y: ctx.y },
    end: { x: MARGIN + CONTENT_W, y: ctx.y },
    thickness: 0.8,
    color: RULE,
  });
  ctx.y -= 14;
}

function paragraph(ctx: Draw, value: string, size: number, font: PDFFont, color: ReturnType<typeof rgb>): void {
  const lines = wrap(pdfSafe(value), font, size, CONTENT_W);
  const leading = size + 4;
  for (const line of lines) {
    ensure(ctx, leading);
    paint(ctx.page, line, MARGIN, ctx.y, size, font, color);
    ctx.y -= leading;
  }
}

function rule(ctx: Draw): void {
  ensure(ctx, 12);
  ctx.page.drawLine({
    start: { x: MARGIN, y: ctx.y },
    end: { x: MARGIN + CONTENT_W, y: ctx.y },
    thickness: 0.8,
    color: RULE,
  });
  ctx.y -= 16;
}

function ensure(ctx: Draw, height: number): void {
  if (ctx.y - height >= BOTTOM) return;
  openPage(ctx, true);
}

function paint(page: PDFPage, value: string, x: number, y: number, size: number, font: PDFFont, color: ReturnType<typeof rgb>): void {
  const text = pdfSafe(value);
  if (!text) return;
  page.drawText(text, { x, y, size, font, color });
}

function fit(width: number, height: number, maxW: number, maxH: number): { width: number; height: number } {
  if (width <= 0 || height <= 0) return { width: maxW, height: Math.min(maxH, 80) };
  const scale = Math.min(maxW / width, maxH / height);
  return { width: width * scale, height: height * scale };
}

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(next, size) <= width) {
      line = next;
      continue;
    }
    if (line) lines.push(line);
    if (font.widthOfTextAtSize(word, size) <= width) {
      line = word;
      continue;
    }
    let chunk = '';
    for (const char of word) {
      if (font.widthOfTextAtSize(chunk + char, size) > width && chunk) {
        lines.push(chunk);
        chunk = char;
      } else chunk += char;
    }
    line = chunk;
  }
  if (line) lines.push(line);
  return lines;
}

function pageHasContents(page: PDFPage): boolean {
  try {
    const contents = (page.node as unknown as { Contents: () => unknown }).Contents();
    return contents != null;
  } catch {
    return false;
  }
}

function pdfSafe(value: string): string {
  const mapped = value
    .replace(/≈/g, '~')
    .replace(/→/g, ' to ')
    .replace(/[–—]/g, '-')
    .replace(/…/g, '...')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'");
  let out = '';
  for (const char of mapped) {
    const code = char.charCodeAt(0);
    if (code === 10 || code === 9 || (code >= 32 && code <= 126) || code === 0xb0 || code === 0xb7) out += char;
  }
  return out;
}
