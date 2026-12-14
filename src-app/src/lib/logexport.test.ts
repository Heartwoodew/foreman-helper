import { describe, expect, it } from 'vitest';
import { unzipSync } from 'fflate';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { mgaToWgs } from './mga.ts';
import {
  buildLogExport,
  canSeeCosting,
  exportFileName,
  nameExportFiles,
  photoCaption,
  readExportRole,
  sniffKind,
  stripMoney,
} from './logexport.ts';
import { renderLogPdf } from './logpdf.ts';
import { buildExportZip, deliverExport } from './logpack.ts';
import { photoFixFromReading } from './photolocate.ts';
import { GREENBANK_PROJECT_ID, seedProjects } from './projects.ts';
import type { LogRecord, PhotoMeta } from './state.ts';

const monday = '2026-12-07';
const tuesday = '2026-12-08';

function project() {
  const seeded = seedProjects().find((item) => item.id === GREENBANK_PROJECT_ID);
  if (!seeded) throw new Error('missing project');
  return { ...seeded, number: 'OPW-C-201' };
}

function entry(id: string, date: string, fields: Record<string, string>, extra?: Partial<LogRecord>): LogRecord {
  return {
    id,
    date,
    notes: '',
    photoIds: [],
    ticks: {},
    fields,
    projectId: GREENBANK_PROJECT_ID,
    ...extra,
  };
}

function shotMeta(id: string, extra?: Partial<PhotoMeta> & { caption?: string }): PhotoMeta {
  const wgs = mgaToWgs(498_706.8, 6_932_281);
  return {
    takenAt: '2026-12-06T23:15:00.000Z',
    timeSource: 'exif',
    latitude: wgs.latitude,
    longitude: wgs.longitude,
    geoSource: 'exif',
    projectId: GREENBANK_PROJECT_ID,
    projectName: 'Teviot Rd',
    logId: 'diary',
    entryId: 'd1',
    entryLabel: 'Daily diary',
    kind: 'work',
    area: '',
    stampedId: `${id}-stamp`,
    fix: photoFixFromReading({ latitude: wgs.latitude, longitude: wgs.longitude, heading: 277, accuracy: 4 }),
    ...extra,
  };
}

const TINY_PNG = bytesFromBase64('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==');

function bytesFromBase64(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

describe('log export text', () => {
  it('drops prices and leaves hours, weather and chainage', () => {
    expect(stripMoney('Concrete pour $1,250. Crew stayed.')).toBe('Concrete pour. Crew stayed.');
    expect(stripMoney('Plant 45/hr and AUD 80')).not.toMatch(/45|80|AUD/);
    expect(stripMoney('Sam 8 h, shower at 14:00, pH 7.2, 96%')).toBe('Sam 8 h, shower at 14:00, pH 7.2, 96%');
  });

  it('reads a photo caption from the fields a note will use', () => {
    expect(photoCaption(shotMeta('a', { caption: 'Joint made, $20' }))).toBe('Joint made,');
    expect(photoCaption(shotMeta('b', { note: 'Bedding' } as Partial<PhotoMeta>))).toBe('Bedding');
    expect(photoCaption(shotMeta('c'))).toBe('');
  });

  it('lets the foreman see costing files and keeps them off a crew role', () => {
    expect(canSeeCosting('')).toBe(true);
    expect(canSeeCosting('Foreman')).toBe(true);
    expect(canSeeCosting('supervisor')).toBe(true);
    expect(canSeeCosting('Labourer')).toBe(false);
    expect(canSeeCosting('operator')).toBe(false);
    expect(canSeeCosting('crew')).toBe(false);
    expect(readExportRole({ user: { role: 'Leading hand' } })).toBe('Leading hand');
    expect(readExportRole({})).toBe('');
  });
});

describe('daily and weekly export', () => {
  const meta = {
    'shot-1': shotMeta('shot-1', { caption: 'Joint made on the trench' }),
    'pre-1': shotMeta('pre-1', { kind: 'prestart', takenAt: '2026-12-06T21:00:00.000Z' }),
    'cost-1': shotMeta('cost-1', { kind: 'costing', takenAt: '2026-12-06T21:30:00.000Z' }),
  };

  const logs = {
    diary: [
      entry(
        'd1',
        monday,
        {
          weather: 'Fine, 28',
          start: '07:00',
          finish: '15:30',
          delays: 'Rain hold 14:00-15:00',
          chainage: 'Line 1J, ch 40-80',
          deliveries: '375 mm pipe',
          cost: '$999',
          payRate: '45',
        },
        {
          notes: 'Wrote it up. Concrete $450.',
          photoIds: ['shot-1'],
          prestartPhotoIds: ['pre-1'],
          costingPhotoIds: ['cost-1'],
          attendance: [
            { id: 'sam', name: 'Sam Lee', kind: 'crew', onSite: true, hours: '8', notes: '' },
            { id: 'ex', name: '20 t excavator', kind: 'plant', onSite: true, hours: '6', notes: '' },
            { id: 'pred', name: 'Predicted Pat', kind: 'crew', onSite: true, hours: '8', notes: '', predicted: true },
          ],
          work: { lineIds: ['1J'], structureIds: ['2/1J'], status: 'laid', box: null },
        },
      ),
      entry('d2', tuesday, { weather: 'Showers', crew: 'Pat Nguyen', plant: 'Roller' }, { notes: 'Backfill only.' }),
    ],
    pipe: [entry('p1', monday, { pipeId: '1/1J', dn: '375 RRJ', grade: '0.5%' })],
    compaction: [entry('c1', monday, { lot: '3', result: 'fail', ratio: '91', location: 'ch 50' })],
  };

  it('builds one day with crew, plant, the matched trench and no money', () => {
    const doc = buildLogExport({
      mode: 'day',
      date: monday,
      logs,
      photoMeta: meta,
      project: project(),
      foreman: 'Alex Daly',
      includeCosting: true,
    });
    expect(doc.jobName).toBe('Civcorp · Teviot Rd');
    expect(doc.jobNumber).toBe('OPW-C-201');
    expect(doc.foreman).toBe('Alex Daly');
    expect(doc.rangeLabel).toContain('7 Dec 2026');
    expect(doc.pdfName).toBe(exportFileName('day', doc.jobName, monday, monday, 'pdf'));
    const day = doc.days[0];
    expect(day?.crew).toEqual(['Sam Lee, 8 h']);
    expect(day?.crew.join(' ')).not.toContain('Predicted');
    expect(day?.plant).toEqual(['20 t excavator, 6 h']);
    expect(day?.hours).toContain('07:00-15:30');
    expect(day?.hours).toContain('Crew 8 h');
    expect(day?.hours).toContain('Plant 6 h');
    expect(day?.weather).toBe('Fine, 28');
    expect(day?.work).toBe('Line 1J ch 40-80 laid. 1/1J, 375 RRJ, 0.5%');
    expect(day?.work).not.toContain('Pipe laying lot');
    expect(day?.work).not.toContain('Pipe ID');
    expect(day?.pits.join(', ')).toBe('1/1J, 2/1J, line 1J');
    expect(day?.notes).toBe('Wrote it up. Concrete.');
    expect(day?.issues.join(' ')).toContain('Rain hold');
    expect(day?.issues.join(' ')).toContain('Compaction fail');
    expect(day?.shots.find((shot) => shot.id === 'shot-1')).toMatchObject({
      slot: 'photo',
      caption: 'Joint made on the trench',
      time: '09:15 AEST',
    });
    expect(day?.shots.find((shot) => shot.id === 'shot-1')?.feature).toContain('1/1J');
    expect(day?.shots.find((shot) => shot.id === 'pre-1')?.slot).toBe('prestart');
    expect(day?.shots.find((shot) => shot.id === 'cost-1')?.slot).toBe('costing');
    const packed = JSON.stringify(doc);
    expect(packed).not.toContain('$');
    expect(packed).not.toContain('999');
    expect(packed).not.toContain('payRate');
    expect(packed).not.toMatch(/AUD|price|invoice/i);
  });

  it('omits costing files when the role cannot see them', () => {
    const doc = buildLogExport({
      mode: 'day',
      date: monday,
      logs,
      photoMeta: meta,
      project: project(),
      foreman: 'Alex Daly',
      includeCosting: false,
    });
    expect(doc.days[0]?.shots.map((shot) => shot.id)).toEqual(['shot-1', 'pre-1']);
    expect(JSON.stringify(doc)).not.toContain('cost-1');
    expect(JSON.stringify(doc)).not.toContain('costing');
  });

  it('summarises the week, then keeps each worked day', () => {
    const doc = buildLogExport({
      mode: 'week',
      date: tuesday,
      logs,
      photoMeta: meta,
      project: project(),
      foreman: 'Alex Daly',
      includeCosting: true,
    });
    expect(doc.from).toBe(monday);
    expect(doc.to).toBe('2026-12-13');
    expect(doc.summary.figures.map((figure) => `${figure.label} ${figure.value}`)).toEqual(['Days worked 2/7', 'Crew 8 h', 'Plant 6 h', 'Issues 2']);
    expect(doc.summary.figures.find((figure) => figure.label === 'Issues')?.tone).toBe('issue');
    const [first, second] = doc.summary.rows;
    expect(first?.day).toBe('Mon 7 Dec');
    expect(first?.crew).toBe('Sam Lee 8 h');
    expect(first?.plant).toBe('20 t excavator 6 h');
    expect(first?.work).toBe('Line 1J ch 40-80 laid. 1/1J, 375 RRJ, 0.5%');
    expect(first?.work).not.toContain('Pipe laying lot');
    expect(first?.weather).toBe('Fine, 28');
    expect(first?.issues).toContain('Rain hold');
    expect(first?.hasIssue).toBe(true);
    expect(second?.crew).toBe('Pat Nguyen');
    expect(second?.plant).toBe('Roller');
    expect(second?.issues).toBe('None');
    expect(doc.days.map((day) => day.date)).toEqual([monday, tuesday]);
    expect(JSON.stringify(doc)).not.toContain('$');
  });
});

describe('pdf and zip', () => {
  it('embeds a photo and the pages of a document, and zips the originals by day', async () => {
    const doc = buildLogExport({
      mode: 'day',
      date: monday,
      logs: {
        diary: [
          entry('d1', monday, { weather: 'Fine' }, { photoIds: ['shot-1'], prestartPhotoIds: ['sheet'], notes: 'On site.' }),
        ],
      },
      photoMeta: { 'shot-1': shotMeta('shot-1', { caption: 'Looking along the trench' }) },
      project: project(),
      foreman: 'Alex Daly',
      includeCosting: true,
    });
    const blank = await PDFDocument.create();
    const font = await blank.embedFont(StandardFonts.Helvetica);
    for (const label of ['Prestart page 1', 'Prestart page 2']) {
      const page = blank.addPage([200, 200]);
      page.drawText(label, { x: 20, y: 100, size: 12, font });
    }
    const sheet = await blank.save();
    const named = nameExportFiles(doc, { 'shot-1': 'image/png', sheet: 'application/pdf' });
    expect(named.map((file) => file.zipPath)).toEqual(['2026-12-07/photo-1.png', '2026-12-07/prestart-1.pdf']);
    const assets = named.map((file) => ({
      ...file,
      bytes: file.id === 'sheet' ? sheet : TINY_PNG,
      type: file.id === 'sheet' ? 'application/pdf' : 'image/png',
    }));
    const pdf = await renderLogPdf(doc, assets);
    expect(pdf[0]).toBe(0x25);
    const opened = await PDFDocument.load(pdf);
    expect(opened.getPageCount()).toBeGreaterThanOrEqual(3);
    expect(opened.getTitle()).toContain('Teviot Rd');
    expect(opened.getSubject()).toBe('Daily log');
    const zip = buildExportZip(doc.pdfName, pdf, named.map((file) => ({ zipPath: file.zipPath, bytes: file.id === 'sheet' ? sheet : TINY_PNG })));
    const entries = unzipSync(zip);
    expect(Object.keys(entries).sort()).toEqual([doc.pdfName, '2026-12-07/photo-1.png', '2026-12-07/prestart-1.pdf'].sort());
  });

  it('opens the share sheet with the files and does not download if the person closes it', async () => {
    const shared: File[][] = [];
    const downloads: string[] = [];
    const file = { name: 'daily-log.pdf', bytes: Uint8Array.from([1, 2, 3]), type: 'application/pdf' };
    const sent = await deliverExport([file], 'Daily log - Teviot Rd', {
      canShare: () => true,
      share: async (files) => {
        shared.push(files);
      },
      download: (name) => downloads.push(name),
    });
    expect(sent).toBe('shared');
    expect(shared[0]?.map((item) => item.name)).toEqual(['daily-log.pdf']);
    expect(downloads).toEqual([]);
    const closed = await deliverExport([file], 'Daily log', {
      canShare: () => true,
      share: () => Promise.reject(Object.assign(new Error('closed'), { name: 'AbortError' })),
      download: (name) => downloads.push(name),
    });
    expect(closed).toBe('cancelled');
    expect(downloads).toEqual([]);
    const saved = await deliverExport([file], 'Daily log', {
      canShare: () => false,
      share: () => Promise.reject(new Error('no')),
      download: (name) => downloads.push(name),
    });
    expect(saved).toBe('downloaded');
    expect(downloads).toEqual(['daily-log.pdf']);
  });

  it('recognises a pdf and a jpeg from the bytes', () => {
    expect(sniffKind('', Uint8Array.from([0x25, 0x50, 0x44, 0x46]))).toBe('pdf');
    expect(sniffKind('image/jpeg', Uint8Array.from([0xff, 0xd8, 0xff]))).toBe('jpeg');
    expect(sniffKind('application/zip', Uint8Array.from([1, 2, 3, 4]))).toBe('other');
  });
});
