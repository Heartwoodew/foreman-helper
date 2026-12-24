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
    <section id={id} className={open ? 'diary-fold open' : 'diary-fold'}>
      <button type="button" className="diary-fold-toggle" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        {title}
      </button>
      {open ? children : null}
    </section>
  );
}
