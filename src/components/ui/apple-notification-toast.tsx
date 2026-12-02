import { AnimatePresence, motion } from 'motion/react';
import { Bell, CheckCircle2, X } from 'lucide-react';

export interface AppleToastPayload {
  id: number;
  msg: string;
}

interface AppleNotificationToastProps {
  toast: AppleToastPayload | null;
  onDismiss?: () => void;
  onAction?: () => void;
}

export function AppleNotificationToast({
  toast,
  onDismiss,
  onAction,
}: AppleNotificationToastProps) {
  const isHrMemo = Boolean(toast?.msg.startsWith('New HR Memo:'));
  const memoSubject = isHrMemo && toast ? toast.msg.replace(/^New HR Memo:\s*/i, '').trim() : '';

  return (
    <div
      aria-live="polite"
      className="no-print pointer-events-none fixed inset-x-0 top-[max(12px,env(safe-area-inset-top))] z-[95] flex justify-center px-3 sm:top-4 sm:px-4"
    >
      <AnimatePresence>
        {toast ? (
          <motion.div
            key={toast.id}
            role="status"
            initial={{ opacity: 0, y: -36, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -26, scale: 0.94, transition: { duration: 0.22, ease: [0.32, 0, 0.67, 0] } }}
            transition={{ type: 'spring', stiffness: 420, damping: 32, mass: 0.85 }}
            onClick={() => {
              if (isHrMemo && onAction) {
                onAction();
                onDismiss?.();
              } else {
                onDismiss?.();
              }
            }}
            className="pointer-events-auto flex w-full max-w-[380px] cursor-pointer items-center gap-3 rounded-[22px] border border-[#cfe2fc]/30 px-3.5 py-2.5 text-left text-[#f3f6fc] backdrop-blur-xl backdrop-saturate-150 transition-transform active:scale-[0.985]"
            style={{
              background:
                'linear-gradient(142deg, rgba(8, 15, 32, 0.72) 0%, rgba(14, 26, 52, 0.64) 60%, rgba(22, 42, 78, 0.58) 100%)',
              boxShadow:
                '0 20px 52px -12px rgba(0, 0, 0, 0.72), inset 0 1px 0 rgba(230, 240, 255, 0.36), inset 0 -1px 0 rgba(154, 188, 235, 0.14)',
              fontFamily: 'var(--font-sans)',
            }}
          >
            {/* Apple-Style App Icon Badge */}
            <div className="relative shrink-0">
              <img
                src="./icons/icon-192.png"
                alt="MediQ Forms"
                className="h-9 w-9 rounded-[11px] border border-white/15 object-cover shadow-sm"
              />
              <span
                className={`absolute -right-1 -bottom-1 grid h-4.5 w-4.5 place-items-center rounded-full border border-[#0b162c] shadow-sm ${
                  isHrMemo ? 'bg-[#a9c8f2] text-[#070f20]' : 'bg-emerald-400 text-[#051812]'
                }`}
              >
                {isHrMemo ? (
                  <Bell className="h-2.5 w-2.5" strokeWidth={2.5} />
                ) : (
                  <CheckCircle2 className="h-2.5 w-2.5" strokeWidth={2.5} />
                )}
              </span>
            </div>

            {/* Notification Content */}
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-[11px] font-semibold tracking-[0.01em] text-[#a9c8f2]">
                  {isHrMemo ? 'New HR Memo' : 'MediQ Forms'}
                </span>
                <span className="shrink-0 text-[10.5px] font-medium text-[#8fa3bf]">now</span>
              </div>
              <p className="mt-0.5 line-clamp-2 text-[13px] font-medium leading-[1.32] text-white">
                {isHrMemo ? memoSubject || 'New advisory posted' : toast.msg}
              </p>
            </div>

            {onDismiss && (
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={(e) => {
                  e.stopPropagation();
                  onDismiss();
                }}
                className="grid h-7 w-7 shrink-0 cursor-pointer place-items-center rounded-full text-[#9eb0c8] transition hover:bg-white/12 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
