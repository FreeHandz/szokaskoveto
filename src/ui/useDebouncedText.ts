import { useEffect, useRef, useState } from 'react';

/**
 * Szövegmező, amely gépelés közben 400 ms szünet után, illetve elhagyáskor és
 * bezáráskor azonnal ment. A külső (adatbázisbeli) érték változását átveszi, ha nem gépelünk.
 */
export function useDebouncedText(external: string, save: (text: string) => Promise<unknown> | void, delay = 400) {
  const [text, setText] = useState(external);
  const pending = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveRef = useRef(save);
  saveRef.current = save;

  useEffect(() => {
    if (pending.current === null) setText(external);
  }, [external]);

  const flush = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (pending.current !== null) {
      const t = pending.current;
      pending.current = null;
      void saveRef.current(t);
    }
  };

  useEffect(() => () => flush(), []);

  return {
    value: text,
    onChange: (t: string) => {
      setText(t);
      pending.current = t;
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(flush, delay);
    },
    onBlur: flush,
  };
}
