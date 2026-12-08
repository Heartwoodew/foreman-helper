/** Shrink a site photo so a phone can keep a diary without filling its storage. */
export async function shrinkImage(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  try {
    const maxEdge = 1600;
    const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Could not prepare that photo.');
    context.drawImage(bitmap, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.72));
    if (!blob) throw new Error('Could not prepare that photo.');
    return blob;
  } finally {
    bitmap.close();
  }
}

/** A small stamp in the corner of a copy. The caller keeps the unstamped photo. */
export async function burnStamp(blob: Blob, lines: string[]): Promise<Blob> {
  const bitmap = await createImageBitmap(blob);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Could not prepare that photo.');
    context.drawImage(bitmap, 0, 0);
    const text = lines.map((line) => line.trim()).filter(Boolean);
    if (text.length === 0) return blob;
    const fontSize = Math.max(18, Math.round(bitmap.width / 40));
    context.font = `700 ${fontSize}px sans-serif`;
    const pad = Math.round(fontSize * 0.55);
    const lineGap = Math.round(fontSize * 1.25);
    const textWidth = Math.max(...text.map((line) => context.measureText(line).width));
    const boxWidth = Math.min(bitmap.width - pad * 2, Math.ceil(textWidth) + pad * 2);
    const boxHeight = pad * 2 + lineGap * text.length;
    const x = pad;
    const y = Math.max(pad, bitmap.height - boxHeight - pad);
    context.fillStyle = 'rgba(16, 12, 8, 0.82)';
    context.fillRect(x, y, boxWidth, boxHeight);
    context.fillStyle = '#ffffff';
    context.textBaseline = 'top';
    text.forEach((line, index) => {
      context.fillText(line, x + pad, y + pad + index * lineGap, boxWidth - pad * 2);
    });
    const stamped = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.82));
    if (!stamped) throw new Error('Could not prepare that photo.');
    return stamped;
  } finally {
    bitmap.close();
  }
}
