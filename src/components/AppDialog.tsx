'use client';
import { useEffect, useId, useRef, useState } from 'react';
import { useNativeDialogBackdropDismiss } from './modals/usePanelFocus';

export type DialogChoice = {
  id: string;
  label: string;
  variant?: 'primary' | 'secondary' | 'danger';
};

type Request = {
  title: string;
  message: string;
  input?: boolean;
  inputLabel?: string;
  defaultValue?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'default' | 'danger';
  choices?: DialogChoice[];
};

export function useAppDialog() {
  const [request, setRequest] = useState<Request | null>(null);
  const resolve = useRef<((value: string | null) => void) | null>(null);
  const ask = (next: Omit<Request, 'choices'>) =>
    new Promise<string | null>(done => {
      resolve.current?.(null);
      resolve.current = done;
      setRequest(next);
    });
  const choose = (next: { title: string; message: string; choices: DialogChoice[] }) =>
    new Promise<string | null>(done => {
      resolve.current?.(null);
      resolve.current = done;
      setRequest(next);
    });
  const finish = (value: string | null) => {
    resolve.current?.(value);
    resolve.current = null;
    setRequest(null);
  };
  return {
    ask,
    choose,
    isOpen: request !== null,
    dialog: request ? <AppDialog request={request} onFinish={finish} /> : null,
  };
}

function choiceButtonClass(variant: DialogChoice['variant']) {
  if (variant === 'danger') return 'btn-primary app-dialog-danger';
  if (variant === 'primary') return 'btn-primary';
  return 'btn-secondary';
}

function AppDialog({ request, onFinish }: { request: Request; onFinish: (value: string | null) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const backdropDismiss = useNativeDialogBackdropDismiss(() => onFinish(null));

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) {
      dialog.showModal();
    }
  }, []);

  return (
    <dialog
      ref={ref}
      className="app-dialog"
      aria-labelledby={titleId}
      onCancel={event => {
        event.preventDefault();
        event.stopPropagation();
        onFinish(null);
      }}
      onKeyDown={event => {
        if (event.key === 'Escape') {
          event.stopPropagation();
        }
      }}
      {...backdropDismiss}
    >
      <form
        onSubmit={event => {
          event.preventDefault();
          const value = new FormData(event.currentTarget).get('value');
          onFinish(request.input ? String(value || '').trim() : 'confirmed');
        }}
      >
        <h2 id={titleId}>{request.title}</h2>
        <p>{request.message}</p>
        {request.input && (
          <label>
            {request.inputLabel || 'Project name'}
            <input
              className="input-dark"
              name="value"
              defaultValue={request.defaultValue ?? ''}
              autoFocus
              required
              maxLength={100}
            />
          </label>
        )}
        <div className="app-dialog-actions">
          {request.choices ? (
            request.choices.map((choice, index) => (
              <button
                key={choice.id}
                type="button"
                className={choiceButtonClass(choice.variant)}
                autoFocus={index === request.choices!.length - 1}
                onClick={() => onFinish(choice.id)}
              >
                {choice.label}
              </button>
            ))
          ) : (
            <>
              <button type="button" className="btn-secondary" onClick={() => onFinish(null)}>
                {request.cancelLabel || 'Cancel'}
              </button>
              <button
                type="submit"
                className={request.tone === 'danger' ? 'btn-primary app-dialog-danger' : 'btn-primary'}
                autoFocus={!request.input}
              >
                {request.confirmLabel || 'Continue'}
              </button>
            </>
          )}
        </div>
      </form>
    </dialog>
  );
}
