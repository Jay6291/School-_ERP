import { useState, useCallback, createContext, useContext, ReactNode } from 'react'

type ToastKind = 'success' | 'error' | 'info' | 'warning'
type Toast = { id: number; kind: ToastKind; message: string }

const ToastCtx = createContext<{ push: (m: string, k?: ToastKind) => void }>({
  push: () => {},
})

let counter = 1

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])

  const push = useCallback((message: string, kind: ToastKind = 'info') => {
    const id = counter++
    setToasts((t) => [...t, { id, kind, message }])
    setTimeout(() => {
      setToasts((t) => t.filter((x) => x.id !== id))
    }, 3500)
  }, [])

  return (
    <ToastCtx.Provider value={{ push }}>
      {children}
      <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={
              'rounded-md px-4 py-3 text-sm shadow-card border ' +
              (t.kind === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : t.kind === 'error'
                ? 'bg-rose-50 border-rose-200 text-rose-800'
                : t.kind === 'warning'
                ? 'bg-amber-50 border-amber-200 text-amber-800'
                : 'bg-brand-50 border-brand-200 text-brand-800')
            }
          >
            {t.message}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  )
}

export function useToast() {
  return useContext(ToastCtx)
}
