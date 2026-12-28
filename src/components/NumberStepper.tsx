'use client';
import { Minus, Plus } from 'lucide-react';
import { useId } from 'react';

export interface NumberStepperProps {
  id?: string;
  value: number | string;
  onChange: (nextRaw: string) => void;
  min?: number;
  max?: number;
  step?: number;
  inputStep?: number;
  defaultValue?: number;
  ariaLabel?: string;
  label?: string;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  inputClassName?: string;
  minWidth?: number;
  decreaseLabel?: string;
  increaseLabel?: string;
  onBlur?: () => void;
}

export function NumberStepper({
  id,
  value,
  onChange,
  min,
  max,
  step = 1,
  inputStep = 1,
  defaultValue,
  ariaLabel,
  label,
  placeholder,
  disabled = false,
  className = '',
  inputClassName = '',
  decreaseLabel,
  increaseLabel,
  onBlur,
}: NumberStepperProps) {
  const autoId = useId();
  const inputId = id || autoId;
  const rawString = typeof value === 'number' ? (Number.isFinite(value) ? String(value) : '') : value;
  const parsed = rawString.trim() === '' ? null : Number(rawString);
  const validNumeric = parsed !== null && Number.isFinite(parsed) ? parsed : null;

  const clamp = (next: number) => {
    let n = next;
    if (typeof min === 'number') n = Math.max(min, n);
    if (typeof max === 'number') n = Math.min(max, n);
    return Math.round(n * 1000) / 1000;
  };

  const stepValue = (direction: -1 | 1) => {
    const base = validNumeric ?? defaultValue ?? (typeof min === 'number' ? min : 0);
    const next = clamp(validNumeric === null && defaultValue !== undefined ? defaultValue : base + direction * step);
    onChange(String(next));
  };

  const atMin = typeof min === 'number' && validNumeric !== null && validNumeric <= min;
  const atMax = typeof max === 'number' && validNumeric !== null && validNumeric >= max;
  const labelText = ariaLabel || label || 'value';

  return (
    <div className={`vq-stepper-wrap ${className}`.trim()}>
      {label && (
        <label htmlFor={inputId} className="vq-stepper-label">
          {label}
        </label>
      )}
      <div className="vq-stepper" data-stepper={labelText}>
        <button
          type="button"
          className="vq-stepper-btn"
          disabled={disabled || atMin}
          aria-label={decreaseLabel || 'Decrease value'}
          onClick={() => stepValue(-1)}
        >
          <Minus size={13} aria-hidden="true" />
        </button>
        <input
          id={inputId}
          name={id || inputId}
          type="number"
          min={min}
          max={max}
          step={inputStep}
          value={rawString}
          placeholder={placeholder}
          disabled={disabled}
          aria-label={ariaLabel || (!label ? undefined : label)}
          className={`vq-stepper-input ${inputClassName}`.trim()}
          onChange={e => onChange(e.target.value)}
          onBlur={onBlur}
        />
        <button
          type="button"
          className="vq-stepper-btn"
          disabled={disabled || atMax}
          aria-label={increaseLabel || 'Increase value'}
          onClick={() => stepValue(1)}
        >
          <Plus size={13} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
