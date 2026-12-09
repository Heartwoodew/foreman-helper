import { AIError, getAI, getGenerativeModel, GoogleAIBackend, Schema } from 'firebase/ai';
import { blobToDataUrl } from './blob.ts';
import { ensureAppCheck, fieldHelperApp } from './cloud.ts';
import { parseFormExtract, type FormExtract, type FormKind } from './formfill.ts';

/** Gemini Developer API through Firebase AI Logic. The Gemini key stays in Firebase. */
export const FORM_MODEL = 'gemini-2.5-flash';

const person = Schema.object({
  properties: {
    name: Schema.string({ description: 'Name as written on the form. Empty if the line is blank.' }),
    hours: Schema.string({ description: 'Hours worked, a start-finish range, or empty.' }),
    notes: Schema.string({ description: 'Role, plant type, or other note. Empty if none.' }),
  },
});

const formSchema = Schema.object({
  properties: {
    date: Schema.string({ description: 'Date as YYYY-MM-DD. Empty if the form has no date.' }),
    weather: Schema.string({ description: 'Weather as written. Empty if none.' }),
    start: Schema.string({ description: 'Start time as HH:MM. Empty if none.' }),
    finish: Schema.string({ description: 'Finish time as HH:MM. Empty if none.' }),
    crew: Schema.array({ items: person, description: 'People on the form.' }),
    plant: Schema.array({ items: person, description: 'Machines and plant on the form.' }),
    deliveries: Schema.array({ items: Schema.string(), description: 'Materials or deliveries. Empty strings omitted.' }),
    work: Schema.string({ description: 'Work done, as written. Empty if none.' }),
    area: Schema.string({ description: 'Chainage, lot, or area. Empty if none.' }),
    hazards: Schema.string({ description: 'Hazards or controls. Empty if none.' }),
    delays: Schema.string({ description: 'Delays, rain, or hold points. Empty if none.' }),
    visitors: Schema.string({ description: 'Visitors. Empty if none.' }),
    notes: Schema.string({ description: 'Other notes. Empty if none.' }),
  },
});

function prompt(kind: FormKind): string {
  const form = kind === 'prestart' ? 'a site prestart or daily sign-on' : 'a daily costing diary or day sheet';
  return [
    `Read this photo of ${form} for a civil construction crew.`,
    'The form may be printed, handwritten, or both. Copy only what is on the page.',
    'Do not guess a name, a time, or a number you cannot read. Leave that value empty.',
    'People go under crew. Machines, trucks, and plant go under plant.',
    'Hours can be a number or a start-finish range such as 7:00-15:30.',
    'Dates must be YYYY-MM-DD. Clock times must be HH:MM.',
    'Use empty strings and empty arrays when the form does not say.',
  ].join(' ');
}

function errorText(error: unknown): string {
  if (error instanceof Error) return error.message;
  return typeof error === 'string' ? error : '';
}

function httpStatus(error: unknown): number | undefined {
  if (error instanceof AIError && typeof error.customErrorData?.status === 'number') return error.customErrorData.status;
  const labeled = errorText(error).match(/\bHTTP\s+(\d{3})\b/i);
  if (labeled) return Number(labeled[1]);
  const named = errorText(error).match(/\b(401|403|429)\b/);
  return named ? Number(named[1]) : undefined;
}

function timedOut(error: unknown): boolean {
  return /timeout|timed out|deadline/i.test(errorText(error));
}

/** A short line for the diary. The full error is written to the console. */
export function formReadMessage(error: unknown): string {
  console.error(errorText(error) || error);
  const saved = ' The photo is saved.';
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
  if (offline || timedOut(error)) return `No connection.${saved}`;
  const status = httpStatus(error);
  if (error instanceof AIError && error.code === 'fetch-error' && (status === 401 || status === 403)) {
    return `Form reading blocked by App Check.${saved}`;
  }
  if (status === 429) return `Too many reads, try again shortly.${saved}`;
  if (status) return `Could not read that form (HTTP ${status}).${saved}`;
  return `Could not read that form.${saved}`;
}

let readQueue: Promise<unknown> = Promise.resolve();

async function photoPart(file: Blob): Promise<{ mimeType: string; data: string }> {
  const shrunk = await shrinkPhoto(file);
  const url = await blobToDataUrl(shrunk);
  const data = url.split(',')[1] ?? '';
  return { mimeType: shrunk.type || 'image/jpeg', data };
}

async function shrinkPhoto(file: Blob): Promise<Blob> {
  if (typeof createImageBitmap !== 'function' || typeof document === 'undefined') return file;
  try {
    const bitmap = await createImageBitmap(file);
    const max = 1600;
    const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (!context) return file;
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.72));
    return blob ?? file;
  } catch {
    return file;
  }
}

async function readFormPhotoNow(kind: FormKind, file: Blob): Promise<FormExtract> {
  const image = await photoPart(file);
  const app = fieldHelperApp();
  const appCheck = ensureAppCheck(app);
  const ai = getAI(app, {
    backend: new GoogleAIBackend(),
    ...(appCheck ? { useLimitedUseAppCheckTokens: true } : {}),
  });
  const model = getGenerativeModel(ai, {
    model: FORM_MODEL,
    generationConfig: {
      temperature: 0,
      responseMimeType: 'application/json',
      responseSchema: formSchema,
      thinkingConfig: { thinkingBudget: 0 },
    },
  });
  const result = await model.generateContent([prompt(kind), { type: 'inlineData', inlineData: image }]);
  return parseFormExtract(JSON.parse(result.response.text()));
}

/** Read one prestart or costing photo. A second call waits until the one already running finishes. */
export function readFormPhoto(kind: FormKind, file: Blob): Promise<FormExtract> {
  const run = readQueue.then(() => readFormPhotoNow(kind, file), () => readFormPhotoNow(kind, file));
  readQueue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}
