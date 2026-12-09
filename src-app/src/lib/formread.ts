import { AIError, getAI, getGenerativeModel, GoogleAIBackend, Schema } from 'firebase/ai';
import { blobToDataUrl } from './blob.ts';
import { fieldHelperApp } from './cloud.ts';
import { parseFormExtract, type FormExtract, type FormKind } from './formfill.ts';

/** Gemini Developer API through Firebase AI Logic. The Gemini key stays in Firebase. */
export const FORM_MODEL = 'gemini-flash-latest';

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

export function formReadMessage(error: unknown): string {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return 'No signal. The photo is saved. Reading the form needs a connection.';
  }
  if (error instanceof AIError && error.code === 'api-not-enabled') {
    return 'Form reading is not switched on for this Firebase project yet. The photo is saved.';
  }
  return 'Could not read that form. The photo is saved.';
}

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

/** Read one prestart or costing photo. Throws AIError when Firebase AI Logic is not enabled. */
export async function readFormPhoto(kind: FormKind, file: Blob): Promise<FormExtract> {
  const image = await photoPart(file);
  const ai = getAI(fieldHelperApp(), { backend: new GoogleAIBackend() });
  const model = getGenerativeModel(ai, {
    model: FORM_MODEL,
    generationConfig: {
      temperature: 0,
      responseMimeType: 'application/json',
      responseSchema: formSchema,
    },
  });
  const result = await model.generateContent([prompt(kind), { type: 'inlineData', inlineData: image }]);
  return parseFormExtract(JSON.parse(result.response.text()));
}
