import { useEffect, useState } from 'react';
import { getPhoto } from '../lib/storage.ts';

export function PhotoView({ id, large }: { id: string; large?: boolean }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    let objectUrl = '';
    void getPhoto(id).then((blob) => {
      if (!active || !blob) return;
      objectUrl = URL.createObjectURL(blob);
      setUrl(objectUrl);
    });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [id]);
  if (!url) return <span className={large ? 'thumb large' : 'thumb'} />;
  return <img className={large ? 'thumb large' : 'thumb'} src={url} alt="Site photo" />;
}
