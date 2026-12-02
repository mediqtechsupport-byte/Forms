import React, { createContext, useCallback, useContext, useState } from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

type ToastVariant = 'success' | 'error' | 'info';

interface ToastItem {
  id: number;
  title: string;
  description?: string;
  variant: ToastVariant;
}

interface ToastContextValue {
  toast: (title: string, description?: string, variant?: ToastVariant) => void;
}

const ToastContext = createContext<ToastContextValue | undefined>(undefined);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const toast = useCallback(
    (title: string, description?: string, variant: ToastVariant = 'success') => {
      const id = Date.now() + Math.floor(Math.random() * 1000);
      setItems((prev) => [...prev.slice(-2), { id, title, description, variant }]);
      setTimeout(() => {
        setItems((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    []
  );

  const dismiss = (id: number) => setItems((prev) => prev.filter((t) => t.id !== id));

  return (
    <ToastContext.Provider value={{ toast }}>
      <style>{appleToastAnimStyles}</style>
      {children}
      {/* Apple iOS-Style Top-Center Frosted Notification Banner Stack */}
      <div
        aria-live="polite"
        className="no-print pointer-events-none fixed inset-x-0 top-[max(12px,env(safe-area-inset-top))] z-[96] flex flex-col items-center gap-2 px-3 sm:top-4 sm:px-4"
      >
        {items.map((item) => (
          <div
            key={item.id}
            role={item.variant === 'error' ? 'alert' : 'status'}
            onClick={() => dismiss(item.id)}
            className="apple-toast-enter pointer-events-auto flex w-full max-w-[388px] cursor-pointer items-center gap-3 rounded-[22px] border border-[#cfe2fc]/30 px-3.5 py-2.5 text-left text-[#f3f6fc] backdrop-blur-xl backdrop-saturate-150 transition-transform active:scale-[0.985]"
            style={{
              background:
                item.variant === 'error'
                  ? 'linear-gradient(142deg, rgba(36, 10, 20, 0.78) 0%, rgba(24, 12, 26, 0.72) 100%)'
                  : 'linear-gradient(142deg, rgba(8, 15, 32, 0.74) 0%, rgba(14, 26, 52, 0.66) 60%, rgba(22, 42, 78, 0.58) 100%)',
              boxShadow:
                '0 20px 52px -12px rgba(0, 0, 0, 0.72), inset 0 1px 0 rgba(230, 240, 255, 0.36), inset 0 -1px 0 rgba(154, 188, 235, 0.14)',
              fontFamily: 'var(--font-sans)',
            }}
          >
            {/* App Icon with Semantic Corner Indicator */}
            <div className="relative shrink-0">
              <img
                src="./icons/icon-192.png"
                alt="MediQ Forms"
                className="h-9 w-9 rounded-[11px] border border-white/15 object-cover shadow-sm"
              />
              <span
                className={`absolute -right-1 -bottom-1 grid h-4.5 w-4.5 place-items-center rounded-full border border-[#0b162c] shadow-sm ${
                  item.variant === 'error'
                    ? 'bg-rose-400 text-[#26060e]'
                    : item.variant === 'info'
                      ? 'bg-[#a9c8f2] text-[#070f20]'
                      : 'bg-emerald-400 text-[#051812]'
                }`}
              >
                {item.variant === 'error' ? (
                  <AlertCircle className="h-2.5 w-2.5" strokeWidth={2.5} />
                ) : item.variant === 'info' ? (
                  <Info className="h-2.5 w-2.5" strokeWidth={2.5} />
                ) : (
                  <CheckCircle2 className="h-2.5 w-2.5" strokeWidth={2.5} />
                )}
              </span>
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <p className="truncate text-[12.5px] font-semibold text-white">{item.title}</p>
                <span className="shrink-0 text-[10.5px] font-medium text-[#8fa3bf]">now</span>
              </div>
              {item.description && (
                <p className="mt-0.5 line-clamp-2 text-[11.5px] leading-snug text-[#cfdcef]">
                  {item.description}
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                dismiss(item.id);
              }}
              className="grid h-7 w-7 shrink-0 cursor-pointer place-items-center rounded-full text-[#9eb0c8] transition hover:bg-white/12 hover:text-white"
              aria-label="Dismiss notification"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

const appleToastAnimStyles = `
@keyframes apple-toast-drop {
  0% {
    opacity: 0;
    transform: translateY(-28px) scale(0.93);
  }
  100% {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}
.apple-toast-enter {
  animation: apple-toast-drop 340ms cubic-bezier(0.22, 1, 0.36, 1) both;
}
@media (prefers-reduced-motion: reduce) {
  .apple-toast-enter {
    animation: none;
  }
}
`;

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside ToastProvider');
  return ctx;
}
