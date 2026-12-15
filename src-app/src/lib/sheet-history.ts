const closers: Array<() => void> = [];

let listening = false;

function ensureListener() {
  if (listening || typeof window === 'undefined') return;
  listening = true;
  window.addEventListener('popstate', () => {
    const close = closers.pop();
    close?.();
  });
}

/** Push a history entry so the Android back button closes this sheet. */
export function bindSheet(close: () => void): () => void {
  ensureListener();
  history.pushState({ ffhSheet: closers.length + 1 }, '');
  closers.push(close);
  return () => {
    const index = closers.lastIndexOf(close);
    if (index >= 0) closers.splice(index, 1);
  };
}

export function sheetIsOpen(): boolean {
  return closers.length > 0 || Boolean(history.state && typeof history.state === 'object' && 'ffhSheet' in history.state);
}
