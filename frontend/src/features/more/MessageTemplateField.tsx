import { useRef } from 'react';
import type { MessageVariable } from '../../lib/messages';

interface MessageTemplateFieldProps {
  id: string;
  label: string;
  template: string;
  variables: MessageVariable[];
  /** The message as the person will receive it. */
  preview: string;
  onChange: (template: string) => void;
}

/** Editable WhatsApp message with buttons that insert variables and a live preview. */
export function MessageTemplateField({ id, label, template, variables, preview, onChange }: MessageTemplateFieldProps) {
  const textarea = useRef<HTMLTextAreaElement>(null);

  // Inserts the variable where the cursor is, then puts the cursor right after it.
  function insertVariable(token: string) {
    const field = textarea.current;
    const start = field?.selectionStart ?? template.length;
    const end = field?.selectionEnd ?? template.length;
    onChange(template.slice(0, start) + token + template.slice(end));
    requestAnimationFrame(() => {
      field?.focus();
      field?.setSelectionRange(start + token.length, start + token.length);
    });
  }

  return (
    <div className="space-y-4">
      <div>
        <label htmlFor={id} className="mb-1.5 block text-[15px] font-medium">
          {label}
        </label>
        <textarea
          id={id}
          ref={textarea}
          rows={6}
          value={template}
          onChange={(event) => onChange(event.target.value)}
          aria-describedby={`${id}-hint`}
          className="block w-full resize-y rounded-xl border border-line bg-surface px-3.5 py-3 text-[16px] leading-relaxed outline-none focus:border-brand dark:focus:border-accent"
        />
        <div className="mt-2 flex flex-wrap gap-2" aria-label="Inserir na mensagem" role="group">
          {variables.map((variable) => (
            <button
              key={variable.token}
              type="button"
              onClick={() => insertVariable(variable.token)}
              title={variable.label}
              aria-label={`Inserir ${variable.label.toLowerCase()}`}
              className="min-h-11 rounded-full bg-fill px-3.5 font-mono text-[14px] text-ink transition-colors hover:bg-fill-strong"
            >
              {variable.token}
            </button>
          ))}
        </div>
        <p id={`${id}-hint`} className="mt-2 text-[14px] text-muted">
          Sem chave Pix, os parágrafos com {'{chave}'} ou {'{titular}'} saem da mensagem.
        </p>
      </div>

      <figure>
        <figcaption className="mb-1.5 text-[15px] font-medium">Prévia</figcaption>
        <div className="rounded-2xl bg-fill p-3">
          <p className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-success-soft px-3.5 py-2.5 text-[15px] leading-relaxed whitespace-pre-line text-ink">
            {preview || 'A mensagem está vazia.'}
          </p>
        </div>
      </figure>
    </div>
  );
}
