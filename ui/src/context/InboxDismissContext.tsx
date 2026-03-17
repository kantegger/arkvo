import { createContext, useCallback, useContext, useState, type ReactNode } from "react";

const DISMISSED_KEY = "arkvo:inbox:dismissed";

function loadDismissed(): Set<string> {
  try {
    const raw = localStorage.getItem(DISMISSED_KEY);
    return raw ? new Set(JSON.parse(raw)) : new Set();
  } catch {
    return new Set();
  }
}

function saveDismissed(ids: Set<string>) {
  localStorage.setItem(DISMISSED_KEY, JSON.stringify([...ids]));
}

interface InboxDismissContextValue {
  dismissed: Set<string>;
  dismiss: (id: string) => void;
  /** Effective "New" item count computed by the Inbox page. null = not mounted. */
  effectiveNewCount: number | null;
  setEffectiveNewCount: (n: number | null) => void;
  /** Whether the Inbox page currently has visible failed runs. null = not mounted. */
  effectiveHasFailedRuns: boolean | null;
  setEffectiveHasFailedRuns: (v: boolean | null) => void;
}

const InboxDismissContext = createContext<InboxDismissContextValue>({
  dismissed: new Set(),
  dismiss: () => {},
  effectiveNewCount: null,
  setEffectiveNewCount: () => {},
  effectiveHasFailedRuns: null,
  setEffectiveHasFailedRuns: () => {},
});

export function InboxDismissProvider({ children }: { children: ReactNode }) {
  const [dismissed, setDismissed] = useState<Set<string>>(loadDismissed);
  const [effectiveNewCount, setEffectiveNewCount] = useState<number | null>(null);
  const [effectiveHasFailedRuns, setEffectiveHasFailedRuns] = useState<boolean | null>(null);

  const dismiss = useCallback((id: string) => {
    setDismissed((prev) => {
      const next = new Set(prev);
      next.add(id);
      saveDismissed(next);
      return next;
    });
  }, []);

  return (
    <InboxDismissContext.Provider
      value={{
        dismissed,
        dismiss,
        effectiveNewCount,
        setEffectiveNewCount,
        effectiveHasFailedRuns,
        setEffectiveHasFailedRuns,
      }}
    >
      {children}
    </InboxDismissContext.Provider>
  );
}

export function useInboxDismiss() {
  return useContext(InboxDismissContext);
}
