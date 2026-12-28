'use client';

import { Check } from 'lucide-react';
import { useId, type ReactNode } from 'react';

export function Checkbox({
  checked,
  onChange,
  children,
  disabled,
  id,
  name,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: ReactNode;
  disabled?: boolean;
  id?: string;
  name?: string;
}) {
  const autoId = useId();
  const inputId = id || `vq-cb-${autoId}`;
  return (
    <label className="workspace-checkbox" htmlFor={inputId}>
      <input
        id={inputId}
        name={name || inputId}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={event => onChange(event.target.checked)}
      />
      <span className="workspace-checkbox-box" aria-hidden="true">
        <Check size={12} strokeWidth={3} />
      </span>
      <span>{children}</span>
    </label>
  );
}
