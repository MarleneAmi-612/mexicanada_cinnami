import { CheckCircle2, TriangleAlert } from 'lucide-react';
import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';

const GlobalModalContext = createContext(null);

function GlobalModal({ modal, onClose }) {
  const isConfirmation = modal.type === 'confirm';
  const isPositive = modal.type === 'success' || modal.icon === 'success';

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/40 px-4 backdrop-blur-sm">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="global-modal-title"
        aria-describedby="global-modal-message"
        className="w-full max-w-md rounded-3xl border border-[#2C221E]/10 bg-[#FAF2E6] p-6 shadow-2xl sm:p-8"
      >
        <div
          className={`mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full ${
            isPositive
              ? 'bg-[#1E6B38]/10 text-[#1E6B38]'
              : 'bg-[#A8241C]/10 text-[#A8241C]'
          }`}
        >
          {isPositive ? (
            <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
          ) : (
            <TriangleAlert className="h-6 w-6" aria-hidden="true" />
          )}
        </div>
        <h2 id="global-modal-title" className="font-editorial text-2xl font-semibold text-[#2C221E]">
          {modal.title}
        </h2>
        <p id="global-modal-message" className="mt-2 font-ui text-sm leading-relaxed text-[#6A5B53]">
          {modal.message}
        </p>
        <div className="mt-6 flex justify-end gap-3">
          {isConfirmation && (
            <button
              type="button"
              onClick={() => onClose(false)}
              className="min-h-11 rounded-xl border border-[#2C221E]/15 px-4 font-ui text-sm font-bold text-[#2C221E] hover:bg-[#FFFDF9]"
            >
              {modal.cancelLabel}
            </button>
          )}
          <button
            type="button"
            autoFocus
            onClick={() => onClose(isConfirmation)}
            className={`min-h-11 rounded-xl px-4 font-ui text-sm font-bold text-white ${
              isConfirmation && modal.tone === 'danger'
                ? 'bg-[#A8241C] hover:bg-[#8E1E18]'
                : 'bg-[#1B3687] hover:bg-[#152b6b]'
            }`}
          >
            {isConfirmation ? modal.confirmLabel : 'Entendido'}
          </button>
        </div>
      </section>
    </div>
  );
}

export function GlobalModalProvider({ children }) {
  const [modal, setModal] = useState(null);
  const resolverRef = useRef(null);

  const closeModal = useCallback((confirmed = false) => {
    setModal(null);
    const resolve = resolverRef.current;
    resolverRef.current = null;
    resolve?.(confirmed);
  }, []);

  const confirm = useCallback((options) => {
    if (resolverRef.current) {
      resolverRef.current(false);
      resolverRef.current = null;
    }

    return new Promise((resolve) => {
      resolverRef.current = resolve;
      setModal({
        type: 'confirm',
        title: options.title,
        message: options.message,
        confirmLabel: options.confirmLabel || 'Confirmar',
        cancelLabel: options.cancelLabel || 'Cancelar',
        tone: options.tone || 'primary',
        icon: options.icon || 'warning',
      });
    });
  }, []);

  const showSuccess = useCallback((message, title = 'Cambios guardados con éxito') => {
    if (resolverRef.current) {
      resolverRef.current(false);
      resolverRef.current = null;
    }

    setModal({ type: 'success', title, message });
  }, []);

  const contextValue = useMemo(() => ({ confirm, showSuccess }), [confirm, showSuccess]);

  return (
    <GlobalModalContext.Provider value={contextValue}>
      {children}
      {modal && <GlobalModal modal={modal} onClose={closeModal} />}
    </GlobalModalContext.Provider>
  );
}

export function useGlobalModal() {
  const context = useContext(GlobalModalContext);
  if (!context) {
    throw new Error('useGlobalModal debe usarse dentro de GlobalModalProvider.');
  }
  return context;
}
