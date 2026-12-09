import { useEffect, useState, type ReactNode } from 'react';

export function DiaryFold({
  title,
  id,
  startOpen,
  children,
}: {
  title: string;
  id?: string;
  startOpen: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(startOpen);
  useEffect(() => {
    if (startOpen) setOpen(true);
  }, [startOpen]);
  return (
    <details id={id} className="diary-fold" open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>{title}</summary>
      {children}
    </details>
  );
}
