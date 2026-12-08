import { describe, expect, it } from 'vitest';
import { LOGS } from '../content/logs.ts';
import { formatLogDate, weekEndIso, weekStartIso } from './dates.ts';
import {
  IOS_MAILTO_LIMIT,
  MAILTO_LIMIT,
  composeComplete,
  composeDaily,
  composeWeekly,
  emailOrBlank,
  isIosClient,
  mailtoHref,
  outgoingPlan,
  recordsToCsv,
  type MailFile,
} from './logmail.ts';
import { DEFAULT_PROJECT_ID, GREENBANK_PROJECT_ID, seedProjects } from './projects.ts';
import type { LogRecord, PhotoMeta } from './state.ts';

const monday = '2026-12-07';

function project() {
  return { ...seedProjects()[0], reportTo: 'alex@civcorp.example' };
}

function entry(id: string, logDate: string, fields: Record<string, string>, extra?: Partial<LogRecord>): LogRecord {
  return {
    id,
    date: logDate,
    notes: '',
    photoIds: [],
    ticks: {},
    fields,
    projectId: DEFAULT_PROJECT_ID,
    ...extra,
  };
}

describe('daily log draft', () => {
  it('uses the daily subject and only the sections that have data', () => {
    const draft = composeDaily(
      { diary: [entry('d1', monday, { weather: 'Fine, 28°' })] },
      project(),
      monday,
    );
    expect(draft.subject).toBe('Daily log – Civcorp · Yatala – Mon 7 Dec 2026');
    expect(draft.to).toBe('alex@civcorp.example');
    expect(draft.preview).toBe(
      [
        'Civcorp · Yatala',
        'Mon 7 Dec 2026',
        '',
        'Summary',
        'Mon 7 Dec 2026, Civcorp · Yatala. Weather recorded.',
        '',
        'Weather',
        'Fine, 28°',
        '',
      ].join('\n'),
    );
    expect(draft.preview).not.toContain('Lime');
    expect(draft.preview).not.toContain('Pipes');
    expect(draft.preview).not.toContain('Issues');
    expect(draft.preview).not.toContain('$');
    expect(draft.attachCsv).toBe(false);
  });

  it('keeps diary, people, levels, lime, pipes, tests and defects, and skips another project', () => {
    const draft = composeDaily(
      {
        diary: [
          entry('d1', monday, {
            weather: 'Shower at 14:00',
            crew: 'Alex, two labourers',
            plant: '20 t excavator, 6 h',
            chainage: 'SW ch 40',
            delays: 'Rain hold 14:00–15:00',
            deliveries: 'Aglime',
          }, { notes: 'Wrote it before leaving the pad.' }),
        ],
        prestart: [entry('p1', monday, { crew: 'Same crew' }, { ticks: { ppe: true } })],
        ass: [entry('a1', monday, { batch: 'Pad A', lime: '12', product: 'Fine aglime, NV 95%', verification: 'pending' })],
        pipe: [
          entry('pipe1', monday, {
            lot: '4',
            pipeId: 'SW-04',
            dn: '600 class 4 RCP',
            fromCh: '0',
            toCh: '40',
            usInvert: '12.450',
            dsInvert: '12.200',
            grade: '0.5%',
            bedding: 'HS3',
            joint: 'RRJ',
          }),
        ],
        compaction: [entry('c1', monday, { lot: '4', ratio: '98', target: '95', result: 'pass' })],
        dewatering: [entry('w1', monday, { time: '06:30', ph: '7.2', turbidity: '12', withinLimits: 'yes' })],
        traffic: [entry('t1', monday, { tgs: '14', defects: 'Sign down at the taper' })],
      },
      project(),
      monday,
    );
    const other = composeDaily(
      {
        ass: [entry('other', monday, { lime: '99' }, { projectId: GREENBANK_PROJECT_ID })],
        diary: [entry('d1', monday, { weather: 'Fine, 28°' })],
      },
      project(),
      monday,
    );
    const headings = ['Summary', 'Diary notes', 'Weather', 'People and plant', 'Levels', 'Lime', 'Pipes', 'Tests', 'Issues and defects'];
    const indexes = headings.map((heading) => draft.preview.indexOf(heading));
    expect(indexes.every((index, place) => index >= 0 && (place === 0 || index > (indexes[place - 1] ?? -1)))).toBe(true);
    expect(draft.preview).toContain('Wrote it before leaving the pad.');
    expect(draft.preview).toContain('Deliveries: Aglime');
    expect(draft.preview).toContain('Crew: Alex, two labourers');
    expect(draft.preview).toContain('20 t excavator, 6 h');
    expect(draft.preview).toContain('SW-04');
    expect(draft.preview).toContain('12.450 m AHD');
    expect(draft.preview).toContain('12 t');
    expect(draft.preview).toContain('pH 7.2');
    expect(draft.preview).toContain('98 %');
    expect(draft.preview).toContain('Sign down at the taper');
    expect(draft.preview).toContain('Rain hold');
    expect(draft.preview).not.toContain('$');
    expect(other.preview).not.toContain('99');
    expect(other.preview).not.toContain('Lime');
  });

  it('lists the day’s photos, with the stamp, in the summary and the export', () => {
    const photo: PhotoMeta = {
      takenAt: '2026-12-07T04:32:00.000Z',
      timeSource: 'exif',
      latitude: -27.73917,
      longitude: 152.985,
      geoSource: 'exif',
      projectId: DEFAULT_PROJECT_ID,
      projectName: 'Yatala',
      logId: 'diary',
      entryId: 'd1',
      entryLabel: 'Daily diary',
      kind: 'prestart',
      area: 'Pad A',
      stampedId: 'stamp-1',
    };
    const draft = composeDaily(
      { diary: [entry('d1', monday, { weather: 'Fine' }, { prestartPhotoIds: ['shot'] })] },
      project(),
      monday,
      { shot: photo },
    );
    expect(draft.preview).toContain('Photos');
    expect(draft.preview).toContain('Prestart record');
    expect(draft.preview).toContain('14:32 AEST');
    expect(draft.preview).toContain('Pad A');
    expect(draft.preview).toContain('stamped copy kept');
    expect(draft.files.some((file) => file.name.startsWith('photos-') && file.text.includes('Pad A'))).toBe(true);
  });

  it('says when the day has no records and leaves a blank or invalid To address empty', () => {
    const blank = composeDaily({}, { ...project(), reportTo: '' }, monday);
    expect(blank.preview).toContain('No records for this day.');
    expect(blank.to).toBe('');
    expect(composeDaily({}, { ...project(), reportTo: 'not an email' }, monday).to).toBe('');
    expect(emailOrBlank(' alex@civcorp.example ')).toBe('alex@civcorp.example');
  });
});

describe('weekly and complete drafts', () => {
  it('groups Monday to Sunday and leaves the neighbouring week out', () => {
    expect(formatLogDate(monday)).toBe('Mon 7 Dec 2026');
    expect(weekStartIso(monday)).toBe(monday);
    expect(weekEndIso(monday)).toBe('2026-12-13');
    expect(formatLogDate('2026-12-13')).toBe('Sun 13 Dec 2026');
    const logs = {
      diary: [
        entry('sun', '2026-12-06', { weather: 'Sunday rain' }),
        entry('mon', monday, { weather: 'Monday fine' }),
        entry('tue', '2026-12-08', { crew: 'Crew of four' }),
      ],
    };
    const week = composeWeekly(logs, project(), monday);
    expect(week.subject).toBe('Weekly log – Civcorp · Yatala – Mon 7 Dec 2026 to Sun 13 Dec 2026');
    expect(week.preview).toContain('Monday fine');
    expect(week.preview).toContain('Crew of four');
    expect(week.preview).not.toContain('Sunday rain');
    expect(week.preview.indexOf('\nMon 7 Dec 2026\nWeather')).toBeLessThan(week.preview.indexOf('\nTue 8 Dec 2026\n'));
    const complete = composeComplete(logs, project(), monday);
    expect(complete.subject).toBe('Complete job log – Civcorp · Yatala – Sun 6 Dec 2026 to Tue 8 Dec 2026');
    expect(complete.preview).toContain('Diary: 3');
    expect(complete.preview).not.toContain('Sunday rain');
    expect(complete.preview).not.toContain('Monday fine');
    expect(complete.attachCsv).toBe(true);
    expect(complete.files.map((file) => file.name)).toEqual(['diary-civcorp-yatala-2026-12-06-to-2026-12-08.csv']);
    expect(complete.preview).not.toContain('$');
  });

  it('exports the same CSV columns as the log screen', () => {
    const config = LOGS.find((log) => log.id === 'dewatering');
    expect(config).toBeTruthy();
    if (!config) return;
    const csv = recordsToCsv(config, [entry('w1', monday, { ph: '7.2', withinLimits: 'no' }, { notes: 'Stopped the pump' })]);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('Date');
    expect(csv).toContain('pH');
    expect(csv).toContain('Within the plan limits');
    expect(csv).toContain('Stopped the pump');
    expect(csv).toContain('7.2');
  });
});

describe('opening a draft without sending', () => {
  const subject = 'Daily log – Civcorp · Yatala – Mon 7 Dec 2026';

  function sized(target: number): string {
    let body = 'Civcorp · Yatala\nMon 7 Dec 2026\n\nSummary\nWeather recorded.\n\nWeather\n';
    while (mailtoHref('alex@civcorp.example', subject, body).length < target) body += 'a';
    return body;
  }

  it('uses mailto when the link fits, including on an iPhone', () => {
    const preview = 'Civcorp · Yatala\nMon 7 Dec 2026\n\nSummary\nWeather recorded.\n';
    const plan = outgoingPlan({
      to: 'alex@civcorp.example',
      subject,
      preview,
      files: [],
      attachCsv: false,
      ios: true,
      shareText: true,
      shareFiles: true,
    });
    expect(plan.action).toBe('mailto');
    if (plan.action !== 'mailto') return;
    expect(plan.url.startsWith('mailto:alex@civcorp.example?')).toBe(true);
    expect(plan.url).toContain('subject=Daily%20log');
    expect(plan.url.length).toBeLessThanOrEqual(IOS_MAILTO_LIMIT);
    expect(plan.download).toEqual([]);
    expect(isIosClient({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)' })).toBe(true);
    expect(isIosClient({ userAgent: 'Mozilla/5.0', platform: 'MacIntel', maxTouchPoints: 5 })).toBe(true);
    expect(isIosClient({ userAgent: 'Mozilla/5.0 (Linux; Android 14)' })).toBe(false);
  });

  it('shares a long draft on iOS and keeps mailto on a roomier limit', () => {
    const preview = sized(IOS_MAILTO_LIMIT + 40);
    expect(mailtoHref('alex@civcorp.example', subject, preview).length).toBeGreaterThan(IOS_MAILTO_LIMIT);
    expect(mailtoHref('alex@civcorp.example', subject, preview).length).toBeLessThanOrEqual(MAILTO_LIMIT);
    const ios = outgoingPlan({
      to: 'alex@civcorp.example',
      subject,
      preview,
      files: [],
      attachCsv: false,
      ios: true,
      shareText: true,
      shareFiles: false,
    });
    expect(ios.action).toBe('share');
    if (ios.action === 'share') expect(ios.text).toBe(preview.trim());
    const desktop = outgoingPlan({
      to: 'alex@civcorp.example',
      subject,
      preview,
      files: [],
      attachCsv: false,
      ios: false,
      shareText: true,
      shareFiles: false,
    });
    expect(desktop.action).toBe('mailto');
  });

  it('attaches CSV files when sharing can take them, and copies when a long draft cannot be shared', () => {
    const preview = sized(MAILTO_LIMIT + 80);
    const files: MailFile[] = [{ name: 'diary.csv', text: 'date,notes\n', type: 'text/csv' }];
    const shared = outgoingPlan({
      to: '',
      subject,
      preview,
      files,
      attachCsv: true,
      ios: false,
      shareText: true,
      shareFiles: true,
    });
    expect(shared.action).toBe('share');
    if (shared.action !== 'share') return;
    expect(shared.files.map((file) => file.name)).toContain('diary.csv');
    expect(shared.files.some((file) => file.name.endsWith('.txt'))).toBe(true);
    expect(shared.text.length).toBeLessThan(preview.length);
    expect(mailtoHref('', subject, shared.text).length).toBeLessThanOrEqual(MAILTO_LIMIT);

    const copied = outgoingPlan({
      to: 'bad address',
      subject,
      preview,
      files,
      attachCsv: false,
      ios: false,
      shareText: false,
      shareFiles: false,
    });
    expect(copied.action).toBe('copy-mailto');
    if (copied.action !== 'copy-mailto') return;
    expect(copied.copyText).toBe(preview.trim());
    expect(copied.url.startsWith('mailto:?')).toBe(true);
    expect(copied.url.length).toBeLessThanOrEqual(MAILTO_LIMIT);
    expect(copied.download.map((file) => file.name)).toContain('diary.csv');
  });

  it('downloads the CSV when the complete log fits but files cannot be shared', () => {
    const preview = 'Civcorp · Yatala\nComplete job log\n\nSummary\nOne entry.\n';
    const files: MailFile[] = [{ name: 'pipe.csv', text: 'ok', type: 'text/csv' }];
    const plan = outgoingPlan({
      to: 'alex@civcorp.example',
      subject: 'Complete job log – Civcorp · Yatala – Mon 7 Dec 2026 to Mon 7 Dec 2026',
      preview,
      files,
      attachCsv: true,
      ios: true,
      shareText: true,
      shareFiles: false,
    });
    expect(plan.action).toBe('mailto');
    if (plan.action !== 'mailto') return;
    expect(plan.download).toEqual(files);
    expect(plan.url).toContain('body=');
  });
});
