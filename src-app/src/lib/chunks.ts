/** Split a payload so each Firestore document stays under the 1 MB limit. */
export const CHUNK_CHARS = 300_000;

export function chunkString(text: string, size = CHUNK_CHARS): string[] {
  if (!text) return [];
  const out: string[] = [];
  for (let index = 0; index < text.length; index += size) out.push(text.slice(index, index + size));
  return out;
}

export function joinChunks(chunks: string[]): string {
  return chunks.join('');
}
