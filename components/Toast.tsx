'use client';

import { AnimatePresence, motion } from 'motion/react';
import { CheckCircle2, AlertTriangle, Info, X } from 'lucide-react';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info' | 'warning';
  title: string;
  description?: string;
}

interface ToastContainerProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

export function ToastContainer({ toasts, onDismiss }: ToastContainerProps) {
  return (
    <div
      aria-live="polite"
      className="fixed bottom-[68px] right-4 sm:bottom-5 sm:right-5 z-50 flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2 pointer-events-none no-print"
    >
      <AnimatePresence>
        {toasts.map((toast) => {
          const icon =
            toast.type === 'success' ? (
              <CheckCircle2 className="h-5 w-5 text-[#08663a] shrink-0" />
            ) : toast.type === 'error' ? (
              <AlertTriangle className="h-5 w-5 text-[#b91c1c] shrink-0" />
            ) : toast.type === 'warning' ? (
              <AlertTriangle className="h-5 w-5 text-[#b45309] shrink-0" />
            ) : (
              <Info className="h-5 w-5 text-[#08663a] shrink-0" />
            );

          return (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: -12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.98 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="pointer-events-auto flex items-start gap-3 rounded-2xl border border-[#d6e0da] bg-white px-4 py-3.5 shadow-lg shadow-[#04331d]/8"
            >
              <div className="mt-0.5">{icon}</div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-[#0f1f17]">{toast.title}</p>
                {toast.description && (
                  <p className="mt-0.5 text-xs text-[#55695e] leading-relaxed">
                    {toast.description}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => onDismiss(toast.id)}
                aria-label="Fechar notificação"
                className="flex h-7 w-7 items-center justify-center rounded-lg text-[#55695e] hover:bg-[#eef2ef] hover:text-[#0f1f17] transition-colors shrink-0 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
