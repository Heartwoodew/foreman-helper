import { isDesktopApp } from './desktop.ts';
import { TRIMBLE_DEFAULT_HOST, TRIMBLE_DEFAULT_PORT } from './nmea.ts';

const KEY = 'ffh-trimble-pc';

export type TrimbleLink = {
  enabled: boolean;
  mode: 'tcp' | 'serial';
  host: string;
  port: number;
  com: string;
  baud: number;
};

export const DEFAULT_TRIMBLE_LINK: TrimbleLink = {
  enabled: false,
  mode: 'tcp',
  host: TRIMBLE_DEFAULT_HOST,
  port: TRIMBLE_DEFAULT_PORT,
  com: 'COM3',
  baud: 38400,
};

export function loadTrimbleLink(): TrimbleLink {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULT_TRIMBLE_LINK;
    const parsed = JSON.parse(raw) as Partial<TrimbleLink>;
    const port = Number(parsed.port);
    const baud = Number(parsed.baud);
    return {
      enabled: parsed.enabled === true,
      mode: parsed.mode === 'serial' ? 'serial' : 'tcp',
      host: typeof parsed.host === 'string' && parsed.host.trim() ? parsed.host.trim() : TRIMBLE_DEFAULT_HOST,
      port: Number.isFinite(port) && port > 0 && port < 65536 ? port : TRIMBLE_DEFAULT_PORT,
      com: typeof parsed.com === 'string' && parsed.com.trim() ? parsed.com.trim() : 'COM3',
      baud: Number.isFinite(baud) && baud >= 1200 && baud <= 921600 ? baud : 38400,
    };
  } catch {
    return DEFAULT_TRIMBLE_LINK;
  }
}

export function saveTrimbleLink(link: TrimbleLink): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(link));
  } catch {
    // The Windows profile can refuse storage. The choice still applies this visit.
  }
}

type TauriInternals = { invoke?: (command: string, args: TrimbleLink) => Promise<unknown> };

/** Asks the Windows shell to read NMEA. The phone build has no shell, so this does nothing. */
export function applyTrimbleLink(link: TrimbleLink): void {
  if (!isDesktopApp()) return;
  const internals = (window as Window & { __TAURI_INTERNALS__?: TauriInternals }).__TAURI_INTERNALS__;
  void internals?.invoke?.('trimble_connect', link);
}
