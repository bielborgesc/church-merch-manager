import { useEffect, useRef, useState } from 'react';
import { CircleAlert } from 'lucide-react';

// Cloudflare Turnstile, only when the server sends a site key (RN-38). Without a
// key nothing is loaded and no third party sees the page. The server's CSP allows
// challenges.cloudflare.com for the script and the challenge frame.

interface TurnstileOptions {
  sitekey: string;
  callback: (token: string) => void;
  'expired-callback': () => void;
  'error-callback': () => void;
}

interface TurnstileApi {
  render: (element: HTMLElement, options: TurnstileOptions) => string;
  remove: (widgetId: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
const LOAD_ERROR = 'Não foi possível carregar a verificação de segurança. Confira a internet ou desligue o bloqueador de conteúdo e tente de novo.';
const CHALLENGE_ERROR = 'A verificação de segurança não funcionou. Toque em “Tentar de novo”.';

let scriptPromise: Promise<void> | null = null;

function loadScript(): Promise<void> {
  scriptPromise ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SCRIPT_URL;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      script.remove();
      reject(new Error('Turnstile did not load'));
    };
    document.head.append(script);
  }).catch((error: unknown) => {
    // Let "Tentar de novo" load it again instead of reusing the failure.
    scriptPromise = null;
    throw error;
  });
  return scriptPromise;
}

interface AntiBotCheckProps {
  siteKey: string;
  onToken: (token: string | null) => void;
  /** Visible reason the check is missing, so the form can say it next to the send button. */
  onError: (message: string | null) => void;
}

export function AntiBotCheck({ siteKey, onToken, onError }: AntiBotCheckProps) {
  const container = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let widgetId: string | null = null;
    let cancelled = false;
    const fail = (message: string) => {
      if (cancelled) return;
      setError(message);
      onError(message);
      onToken(null);
    };
    loadScript()
      .then(() => {
        if (cancelled || !container.current || !window.turnstile) return;
        widgetId = window.turnstile.render(container.current, {
          sitekey: siteKey,
          callback: (token) => onToken(token),
          'expired-callback': () => onToken(null),
          'error-callback': () => fail(CHALLENGE_ERROR),
        });
      })
      .catch(() => fail(LOAD_ERROR));
    return () => {
      cancelled = true;
      if (widgetId) window.turnstile?.remove(widgetId);
    };
  }, [siteKey, onToken, onError, attempt]);

  return (
    <div>
      <div ref={container} className="flex justify-center" />
      {error && (
        <div role="alert" className="rounded-2xl bg-danger-soft p-4 text-[15px] leading-snug text-danger">
          <p className="flex items-start gap-2.5">
            <CircleAlert aria-hidden className="mt-0.5 size-5 shrink-0" />
            {error}
          </p>
          <button
            type="button"
            onClick={() => {
              setError(null);
              onError(null);
              setAttempt((count) => count + 1);
            }}
            className="mt-2 ml-7 min-h-11 rounded-xl px-3 font-semibold text-danger underline-offset-4 hover:underline"
          >
            Tentar de novo
          </button>
        </div>
      )}
    </div>
  );
}
