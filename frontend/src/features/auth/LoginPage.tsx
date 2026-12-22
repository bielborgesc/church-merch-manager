import { useState, type FormEvent } from 'react';
import { ApiError } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { Button } from '../../components/ui/Button';
import { TextField } from '../../components/ui/TextField';
import { APP_CONFIG } from '../../config/app';

export function LoginPage() {
  const { signIn } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await signIn(email.trim(), password);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Não foi possível entrar. Tente de novo.');
      setSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-dvh flex-col px-6 pt-safe pb-safe lg:items-center lg:justify-center">
      <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-10 lg:flex-none lg:rounded-3xl lg:bg-surface lg:p-10 lg:shadow-raised">
        <img src={APP_CONFIG.appIconUrl} alt="" className="size-20 rounded-[22px] shadow-raised" />
        <h1 className="mt-6 font-display text-[40px] leading-none font-bold tracking-[-0.01em]">{APP_CONFIG.name}</h1>
        <p className="mt-2 text-[17px] text-muted">{APP_CONFIG.tagline}</p>

        <form onSubmit={handleSubmit} className="mt-10 space-y-4" noValidate>
          <TextField
            label="E-mail"
            type="email"
            name="email"
            autoComplete="username"
            inputMode="email"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="next"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
          <TextField
            label="Senha"
            type="password"
            name="password"
            autoComplete="current-password"
            enterKeyHint="go"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          <Button type="submit" size="lg" fullWidth loading={submitting} disabled={!email || !password} className="!mt-6">
            Entrar
          </Button>
          <p role="alert" className="min-h-6 text-center text-[15px] text-danger">
            {error}
          </p>
        </form>
      </div>
      <p className="pb-4 text-center text-[13px] text-muted lg:pt-6">Esqueceu a senha? Fale com a administração.</p>
    </main>
  );
}
