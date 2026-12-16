import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { addDays, DEFAULT_DAY_BOUNDARY, logicalDate } from '../lib/day';
import { useNow, useSetting } from '../ui/hooks';

interface DateContextValue {
  today: string;
  selectedDate: string;
  isToday: boolean;
  setSelectedDate: (date: string) => void;
  prevDay: () => void;
  nextDay: () => void;
  goToday: () => void;
}

const Ctx = createContext<DateContextValue | null>(null);

export function DateProvider({ children }: { children: ReactNode }) {
  const boundary = useSetting('dayBoundary', DEFAULT_DAY_BOUNDARY);
  const now = useNow();
  const today = logicalDate(now, boundary);
  const [selected, setSelected] = useState(today);

  // Napváltáskor, ha a felhasználó a „ma” napon állt, kövesse az új napot.
  const prevToday = useRef(today);
  useEffect(() => {
    if (prevToday.current !== today) {
      setSelected((s) => (s === prevToday.current ? today : s > today ? today : s));
      prevToday.current = today;
    }
  }, [today]);

  const setSelectedDate = useCallback((d: string) => setSelected(d > today ? today : d), [today]);
  const value = useMemo<DateContextValue>(
    () => ({
      today,
      selectedDate: selected,
      isToday: selected === today,
      setSelectedDate,
      prevDay: () => setSelected((s) => addDays(s, -1)),
      nextDay: () => setSelected((s) => (s < today ? addDays(s, 1) : s)),
      goToday: () => setSelected(today),
    }),
    [today, selected, setSelectedDate],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useDate(): DateContextValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('DateProvider hiányzik');
  return v;
}
