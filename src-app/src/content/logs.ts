import type { LogId, LogRecord } from '../lib/state.ts';

export type FieldKind = 'text' | 'textarea' | 'select';

export type LogField = {
  key: string;
  label: string;
  unit?: string;
  kind: FieldKind;
  options?: { value: string; label: string }[];
  placeholder?: string;
};

export type TickItem = { id: string; text: string };

export type LogConfig = {
  id: LogId;
  title: string;
  blurb: string;
  fields: LogField[];
  ticks: TickItem[];
  summary: (record: LogRecord) => string;
};

export const PRESTART_TICKS: TickItem[] = [
  { id: 'tgs', text: 'Approved TMP and today’s TGS are on site and match the work' },
  { id: 'talk', text: 'Crew prestart done, including escape routes and today’s hold points' },
  { id: 'services', text: 'Services located. Before You Dig enquiry is current for today’s dig' },
  { id: 'plant', text: 'Plant prestarts done. Reversing alarms and exclusions are in place' },
  { id: 'trench', text: 'Trench support or batter matches the design. No one is in an unsafe trench' },
  { id: 'water', text: 'If dewatering: plan, discharge point and meters are on site' },
  { id: 'ass', text: 'If disturbing ASS ground: the management plan is on site' },
  { id: 'hold', text: 'Hold points for today’s lots are identified and will not be skipped' },
  { id: 'weather', text: 'Weather and wet-weather controls checked' },
  { id: 'emergency', text: 'First aid, emergency contacts and the assembly point are known' },
  { id: 'ppe', text: 'PPE matches the SWMS, including traffic tickets where they are required' },
];

export const TRAFFIC_TICKS: TickItem[] = [
  { id: 'match', text: 'TGS number matches today’s work, not an old photocopy' },
  { id: 'signs', text: 'Signs, tapers, cones and devices match the drawing' },
  { id: 'people', text: 'Controllers are where the drawing puts them, with an escape path' },
  { id: 'tickets', text: 'TMI and controller tickets on site are current' },
  { id: 'night', text: 'If anything stays out overnight, it still matches the work and is reflective' },
  { id: 'plant', text: 'Pedestrians are outside the swing and travel path of plant' },
  { id: 'port', text: 'Port induction and MSIC checked, if this is port land' },
];

const yesNo = [
  { value: '', label: 'Not set' },
  { value: 'yes', label: 'Yes' },
  { value: 'no', label: 'No' },
];

export const LOGS: LogConfig[] = [
  {
    id: 'prestart',
    title: 'Prestart',
    blurb: 'A starter daily site check. Align it to the SWMS. It does not replace the company’s prestart form.',
    ticks: PRESTART_TICKS,
    fields: [{ key: 'crew', label: 'Crew on site', kind: 'text', placeholder: 'Names or numbers' }],
    summary: (record) => {
      const done = PRESTART_TICKS.filter((item) => record.ticks[item.id]).length;
      return `${done} of ${PRESTART_TICKS.length} checked`;
    },
  },
  {
    id: 'dewatering',
    title: 'Dewatering and water quality',
    blurb: 'One row each time you test before a release. If a reading fails, stop the discharge and record what you did.',
    ticks: [],
    fields: [
      { key: 'time', label: 'Time', kind: 'text', placeholder: '06:30' },
      { key: 'location', label: 'Discharge point', kind: 'text' },
      { key: 'ph', label: 'pH', kind: 'text', placeholder: '7.2' },
      { key: 'turbidity', label: 'Turbidity', unit: 'NTU', kind: 'text' },
      { key: 'oxygen', label: 'Dissolved oxygen', kind: 'text', placeholder: 'Optional, mg/L or % sat' },
      { key: 'flow', label: 'Flow or pump hours', kind: 'text' },
      { key: 'withinLimits', label: 'Within the plan limits', kind: 'select', options: yesNo },
      { key: 'action', label: 'Action if it failed', kind: 'textarea' },
    ],
    summary: (record) => {
      const ph = record.fields.ph ? `pH ${record.fields.ph}` : 'pH —';
      const ntu = record.fields.turbidity ? `${record.fields.turbidity} NTU` : 'turbidity —';
      const flag = record.fields.withinLimits === 'no' ? ' · OUT' : '';
      return `${ph}, ${ntu}${flag}`;
    },
  },
  {
    id: 'ass',
    title: 'ASS treatment and validation',
    blurb: 'One row per batch. Verification is the laboratory Net Acidity result, not a field pH kit.',
    ticks: [],
    fields: [
      { key: 'batch', label: 'Batch', kind: 'text', placeholder: 'Pad A, lift 2' },
      { key: 'location', label: 'Location', kind: 'text' },
      { key: 'volume', label: 'Volume', unit: 'm³', kind: 'text' },
      { key: 'lime', label: 'Aglime used', unit: 't', kind: 'text' },
      { key: 'product', label: 'Product and neutralising value', kind: 'text', placeholder: 'Fine aglime, NV 95%' },
      {
        key: 'verification',
        label: 'Verification',
        kind: 'select',
        options: [
          { value: '', label: 'Not set' },
          { value: 'pending', label: 'Waiting on the lab' },
          { value: 'pass', label: 'Pass' },
          { value: 'fail', label: 'Fail — retreat' },
          { value: 'retreated', label: 'Retreated and retested' },
        ],
      },
      { key: 'netAcidity', label: 'Verification net acidity', kind: 'text' },
      { key: 'phkcl', label: 'pHKCl', kind: 'text' },
    ],
    summary: (record) => {
      const batch = record.fields.batch || 'Batch';
      const lime = record.fields.lime ? `${record.fields.lime} t lime` : 'lime not entered';
      return `${batch} · ${lime}`;
    },
  },
  {
    id: 'pipe',
    title: 'Pipe laying lot',
    blurb: 'Record the pipe before it is buried. Survey still has to release the hold point. This log does not replace the as-constructed.',
    ticks: [],
    fields: [
      { key: 'lot', label: 'Lot', kind: 'text' },
      { key: 'pipeId', label: 'Pipe ID or mark', kind: 'text' },
      { key: 'dn', label: 'DN and class', kind: 'text', placeholder: '600 class 4 RCP' },
      { key: 'fromCh', label: 'Chainage from', unit: 'm', kind: 'text' },
      { key: 'toCh', label: 'Chainage to', unit: 'm', kind: 'text' },
      { key: 'usInvert', label: 'Upstream invert', unit: 'm AHD', kind: 'text' },
      { key: 'dsInvert', label: 'Downstream invert', unit: 'm AHD', kind: 'text' },
      { key: 'grade', label: 'Grade', kind: 'text', placeholder: '0.5% or 1 in 200' },
      { key: 'bedding', label: 'Bedding and haunch', kind: 'text', placeholder: 'HS3, 100 mm bedding, haunch compacted' },
      { key: 'joint', label: 'Joint', kind: 'text', placeholder: 'RRJ, clean, gap to the mark, made in the dry' },
    ],
    summary: (record) => {
      const id = record.fields.pipeId || record.fields.lot || 'Pipe';
      const grade = record.fields.grade ? ` · ${record.fields.grade}` : '';
      return `${id}${grade}`;
    },
  },
  {
    id: 'compaction',
    title: 'Compaction test register',
    blurb: 'Enter the reported result. A pass here is a field check against the target you type. TMR lots are judged on the Q020 characteristic value.',
    ticks: [],
    fields: [
      { key: 'lot', label: 'Lot', kind: 'text' },
      { key: 'location', label: 'Location or chainage', kind: 'text' },
      {
        key: 'zone',
        label: 'Zone',
        kind: 'select',
        options: [
          { value: '', label: 'Not set' },
          { value: 'bedding', label: 'Bedding or haunch' },
          { value: 'side', label: 'Side zone' },
          { value: 'overlay', label: 'Overlay' },
          { value: 'subgrade', label: 'Subgrade' },
          { value: 'fill', label: 'General fill' },
          { value: 'other', label: 'Other' },
        ],
      },
      {
        key: 'method',
        label: 'Method',
        kind: 'select',
        options: [
          { value: '', label: 'Not set' },
          { value: 'density-ratio', label: 'Density ratio, AS 1289.5.4.1' },
          { value: 'hilf', label: 'Hilf, AS 1289.5.7.1' },
          { value: 'nuclear', label: 'Nuclear gauge, AS 1289.5.8.1' },
          { value: 'other', label: 'Other' },
        ],
      },
      { key: 'fieldDry', label: 'Field dry density', unit: 't/m³', kind: 'text' },
      { key: 'moisture', label: 'Moisture', unit: '%', kind: 'text' },
      { key: 'mdd', label: 'MDD', unit: 't/m³', kind: 'text' },
      { key: 'ratio', label: 'Density ratio', unit: '%', kind: 'text' },
      { key: 'target', label: 'Target', unit: '%', kind: 'text', placeholder: '95 or 98' },
      {
        key: 'result',
        label: 'Field check',
        kind: 'select',
        options: [
          { value: '', label: 'Not set' },
          { value: 'pass', label: 'Pass' },
          { value: 'fail', label: 'Fail — rework' },
        ],
      },
    ],
    summary: (record) => {
      const ratio = record.fields.ratio ? `${record.fields.ratio}%` : 'ratio —';
      const result = record.fields.result === 'pass' ? 'pass' : record.fields.result === 'fail' ? 'FAIL' : 'not judged';
      return `${record.fields.lot || 'Lot'} · ${ratio} · ${result}`;
    },
  },
  {
    id: 'traffic',
    title: 'Traffic daily inspection',
    blurb: 'Check the approved scheme that matches today’s work. Do not redesign a taper in this form.',
    ticks: TRAFFIC_TICKS,
    fields: [
      { key: 'tgs', label: 'TGS number', kind: 'text' },
      { key: 'location', label: 'Location', kind: 'text' },
      { key: 'defects', label: 'Defects and who you called', kind: 'textarea' },
    ],
    summary: (record) => record.fields.tgs || 'TGS not numbered',
  },
  {
    id: 'diary',
    title: 'Daily diary',
    blurb: 'Write it the same day. Weather, crew, plant, deliveries, delays and the chainage you were on.',
    ticks: [],
    fields: [
      { key: 'weather', label: 'Weather', kind: 'text', placeholder: 'Fine, 28°, shower at 14:00' },
      { key: 'start', label: 'Start', kind: 'text', placeholder: '07:00' },
      { key: 'finish', label: 'Finish', kind: 'text', placeholder: '15:30' },
      { key: 'crew', label: 'Crew', kind: 'textarea', placeholder: 'Names, roles, hours' },
      { key: 'plant', label: 'Plant and hours', kind: 'textarea' },
      { key: 'deliveries', label: 'Deliveries', kind: 'textarea', placeholder: 'Pipe, aglime, concrete' },
      { key: 'chainage', label: 'Work and area', kind: 'text', placeholder: 'Line 1A, ch 40–80' },
      { key: 'hazards', label: 'Hazards', kind: 'textarea' },
      { key: 'delays', label: 'Delays, rain and hold points', kind: 'textarea' },
      { key: 'visitors', label: 'Visitors', kind: 'text' },
    ],
    summary: (record) => record.fields.weather || record.fields.chainage || 'Diary entry',
  },
];

export function logById(id: string): LogConfig | undefined {
  return LOGS.find((log) => log.id === id);
}
