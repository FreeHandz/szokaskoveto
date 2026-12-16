import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';

interface ToastItem {
  id: number;
  message: string;
  undo?: () => void | Promise<void>;
  tone?: 'info' | 'error';
  action?: { label: string; run: () => void | Promise<void> };
}

interface ToastApi {
  /** Rövid üzenet; ha van undo, 5 másodpercig „Visszavonás” gombbal. */
  show: (message: string, options?: { undo?: ToastItem['undo']; tone?: ToastItem['tone']; durationMs?: number; action?: ToastItem['action'] }) => void;
}

const Ctx = createContext<ToastApi | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => setItems((xs) => xs.filter((x) => x.id !== id)), []);

  const show = useCallback<ToastApi['show']>(
    (message, options = {}) => {
      const id = nextId.current++;
      // Mindig csak a legutóbbi üzenet látszik, hogy ne takarja el a listát.
      setItems([{ id, message, undo: options.undo, tone: options.tone, action: options.action }]);
      setTimeout(() => dismiss(id), options.durationMs ?? (options.undo || options.action ? 6000 : 3500));
    },
    [dismiss],
  );

  return (
    <Ctx.Provider value={{ show }}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={`toast ${t.tone === 'error' ? 'toast-error' : ''}`}>
            <span>{t.message}</span>
            {t.action && (
              <button
                className="toast-undo"
                onClick={async () => {
                  dismiss(t.id);
                  await t.action?.run();
                }}
              >
                {t.action.label}
              </button>
            )}
            {t.undo && (
              <button
                className="toast-undo"
                onClick={async () => {
                  dismiss(t.id);
                  await t.undo?.();
                }}
              >
                Visszavonás
              </button>
            )}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

export function useToast(): ToastApi {
  const v = useContext(Ctx);
  if (!v) throw new Error('ToastProvider hiányzik');
  return v;
}
