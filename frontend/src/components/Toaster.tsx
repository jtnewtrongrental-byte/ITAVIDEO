import { CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { useToastStore } from '../stores/toast';

export function Toaster() {
  const { toasts, remove } = useToastStore();
  if (!toasts.length) return null;
  return (
    <div className="toaster" role="status" aria-live="polite">
      {toasts.map((toast) => (
        <div key={toast.id} className={`toast toast-${toast.kind}`}>
          <span className="toast-icon">
            {toast.kind === 'success' ? <CheckCircle2 size={16} /> : toast.kind === 'error' ? <XCircle size={16} /> : <Info size={16} />}
          </span>
          <span>{toast.message}</span>
          <button type="button" aria-label="Dismiss" onClick={() => remove(toast.id)}>
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}
