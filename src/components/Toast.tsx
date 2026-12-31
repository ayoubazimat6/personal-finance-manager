import { CircleAlert, CircleCheck, X } from 'lucide-react';
import { createContext, use, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

type Kind = 'success' | 'error';
interface Message { id: number; text: string; kind: Kind }
const ToastContext = createContext<(text: string, kind?: Kind) => void>(() => {});
export const useToast = () => use(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState<Message | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const show = useCallback((text: string, kind: Kind = 'success') => setMessage({ id: Date.now(), text, kind }), []);

  useEffect(() => {
    if (!message) return;
    // Popover : s'affiche au-dessus des feuilles modales ouvertes.
    const el = box.current;
    if (el?.matches(':popover-open')) el.hidePopover();
    el?.showPopover();
    const timer = setTimeout(() => setMessage(null), message.kind === 'error' ? 8000 : 3500);
    return () => clearTimeout(timer);
  }, [message]);

  return (
    <ToastContext value={show}>
      {children}
      <div ref={box} popover="manual" role={message?.kind === 'error' ? 'alert' : 'status'} className="fixed inset-x-4 top-4 bottom-auto mx-auto w-auto max-w-md bg-transparent">
        {message && (
          <div className="flex items-start gap-3 rounded-xl bg-ink py-3 pr-2 pl-4 text-bg shadow-lg">
            {message.kind === 'error' ? <CircleAlert className="mt-0.5 size-5 shrink-0" aria-hidden /> : <CircleCheck className="mt-0.5 size-5 shrink-0" aria-hidden />}
            <p className="flex-1 text-[0.95rem]">{message.text}</p>
            <button type="button" className="-my-1.5 grid size-9 place-items-center rounded-lg" aria-label="Fermer" onClick={() => setMessage(null)}><X className="size-4" /></button>
          </div>
        )}
      </div>
    </ToastContext>
  );
}
