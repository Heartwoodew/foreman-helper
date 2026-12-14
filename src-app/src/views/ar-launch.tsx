import { createContext, useContext, type ReactNode } from 'react';

const ArLaunchContext = createContext<(() => void) | null>(null);

export function ArLaunchProvider({ onOpen, children }: { onOpen: () => void; children: ReactNode }) {
  return <ArLaunchContext.Provider value={onOpen}>{children}</ArLaunchContext.Provider>;
}

export function useArLaunch(): (() => void) | null {
  return useContext(ArLaunchContext);
}
