import { useEffect, useState } from 'react';
import { getPhoto } from '../lib/storage.ts';

export function PhotoView({
  id,
  fallbackId,
  large,
  refresh = 0,
  onMissingChange,
}: {
  id: string;
  fallbackId?: string;
  large?: boolean;
  refresh?: number;
  onMissingChange?: (missing: boolean) => void;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    let active = true;
    let objectUrl = '';
    setUrl(null);
    setMissing(false);
    onMissingChange?.(false);
    void (async () => {
      let blob = await getPhoto(id);
      if (!blob && fallbackId && fallbackId !== id) blob = await getPhoto(fallbackId);
      if (!active) return;
      if (!blob) {
        setMissing(true);
        onMissingChange?.(true);
        return;
      }
      objectUrl = URL.createObjectURL(blob);
      setUrl(objectUrl);
    })();
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [id, fallbackId, refresh]);
  if (url) return <img className={large ? 'thumb large' : 'thumb'} src={url} alt="Site photo" />;
  if (missing) {
    return (
      <span className={large ? 'thumb large missing' : 'thumb missing'} role="img" aria-label="Photo not on this phone">
        <span className="thumb-miss">No photo</span>
      </span>
    );
  }
  return <span className={large ? 'thumb large' : 'thumb'} aria-hidden="true" />;
}
