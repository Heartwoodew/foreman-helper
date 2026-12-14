/**
 * A short note stored on the photo itself.
 * Prices are stripped. Money stays out of photo notes so the crew never see a rate or a cost.
 */

export const PHOTO_NOTE_LIMIT = 180;

function moneyPattern(): RegExp {
  return /(?:(?:aud|usd|a\$|au\$|\$)\s*\d[\d,]*(?:\.\d+)?)|(?:\b\d[\d,]*(?:\.\d+)?\s*(?:dollars|aud|usd)\b)|(?:\b(?:price|prices|cost|costs|rate|rates|charge|charges)\b\s*(?:is|of|at|:|-)?\s*\$?\s*\d[\d,]*(?:\.\d+)?(?:\s*(?:dollars|aud|usd))?)/gi;
}

/** Drop currency and price phrases. Crew-visible diary text uses this too, without the photo length cap. */
export function stripMoney(value: string): string {
  return value
    .replace(moneyPattern(), ' ')
    .replace(/\$/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([,.;:)])/g, '$1')
    .replace(/[([]\s*[)\]]/g, '')
    .trim();
}

/** Drop currency and price phrases. The rest of the note stays. */
export function cleanPhotoNote(value: string): string {
  return stripMoney(value).slice(0, PHOTO_NOTE_LIMIT);
}

export function noteHadPrice(value: string): boolean {
  return cleanPhotoNote(value) !== value.replace(/\s{2,}/g, ' ').trim();
}
