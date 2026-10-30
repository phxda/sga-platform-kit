"use client";

import { Cross2Icon } from "@radix-ui/react-icons";
import * as RadixToast from "@radix-ui/react-toast";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { buttonClass } from "./button";

export type ToastInput = {
  title: string;
  description?: string;
  /** When set, the toast offers Undo and calls this when it is pressed. */
  onUndo?: () => void;
  /** Milliseconds before it goes away. Default 8000. */
  duration?: number;
};

type ToastItem = ToastInput & { id: number };

const ToastContext = createContext<{
  show: (toast: ToastInput) => void;
} | null>(null);

/** `show({ title: "Status changed", onUndo })`. Needs a ToastProvider above it. */
export function useToast() {
  const context = useContext(ToastContext);
  if (!context) throw new Error("useToast needs a ToastProvider above it.");
  return context;
}

let nextId = 1;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const show = useCallback((toast: ToastInput) => {
    setToasts((current) => [...current, { ...toast, id: nextId++ }]);
  }, []);
  const remove = (id: number) =>
    setToasts((current) => current.filter((toast) => toast.id !== id));
  const value = useMemo(() => ({ show }), [show]);

  return (
    <ToastContext.Provider value={value}>
      <RadixToast.Provider swipeDirection="left" label="Notifications">
        {children}
        {toasts.map((toast) => (
          <RadixToast.Root
            key={toast.id}
            duration={toast.duration ?? 8000}
            onOpenChange={(open) => {
              if (!open) remove(toast.id);
            }}
            className="flex animate-toast-in items-start gap-3 rounded-sheet border border-line bg-surface-raised p-3 pl-4 shadow-popover"
          >
            <div className="flex min-w-0 flex-1 flex-col">
              <RadixToast.Title className="text-table font-semibold text-ink">
                {toast.title}
              </RadixToast.Title>
              {toast.description && (
                <RadixToast.Description className="text-caption text-ink-muted">
                  {toast.description}
                </RadixToast.Description>
              )}
            </div>
            {toast.onUndo && (
              <RadixToast.Action
                altText={`Undo: ${toast.title}`}
                onClick={toast.onUndo}
                className={buttonClass("ghost", "sm")}
              >
                Undo
              </RadixToast.Action>
            )}
            <RadixToast.Close
              aria-label="Dismiss"
              className={buttonClass("quiet", "sm", true)}
            >
              <Cross2Icon aria-hidden="true" />
            </RadixToast.Close>
          </RadixToast.Root>
        ))}
        {/* Bottom left; above the 4rem bottom bar on phones. */}
        <RadixToast.Viewport className="fixed bottom-20 left-4 z-[60] flex w-[calc(100%-2rem)] max-w-sm flex-col gap-2 outline-none md:bottom-4" />
      </RadixToast.Provider>
    </ToastContext.Provider>
  );
}
