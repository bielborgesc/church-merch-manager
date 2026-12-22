import { useId, type InputHTMLAttributes, type ReactNode, type Ref } from 'react';

interface TextFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: string;
  hint?: ReactNode;
  /** Short text shown inside the field, before the value (e.g. "R$"). */
  prefix?: string;
  ref?: Ref<HTMLInputElement>;
}

export function TextField({ label, error, hint, prefix, className = '', id, ...rest }: TextFieldProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const messageId = `${inputId}-message`;

  return (
    <div className={`min-w-0 ${className}`}>
      <label htmlFor={inputId} className="mb-1.5 block text-[15px] font-medium text-ink">
        {label}
      </label>
      <div
        className={`flex min-h-12 items-center rounded-xl border bg-surface px-3.5 transition-colors focus-within:border-brand dark:focus-within:border-accent ${error ? 'border-danger' : 'border-line'}`}
      >
        {prefix && <span className="mr-2 text-muted">{prefix}</span>}
        <input
          id={inputId}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || hint ? messageId : undefined}
          className="min-w-0 flex-1 bg-transparent py-2.5 text-ink outline-none placeholder:text-muted/80"
          {...rest}
        />
      </div>
      {(error || hint) && (
        <p id={messageId} className={`mt-1.5 text-[14px] ${error ? 'text-danger' : 'text-muted'}`}>
          {error ?? hint}
        </p>
      )}
    </div>
  );
}
