import { useState, type FormEvent } from 'react';
import { Check, Copy, KeyRound, RefreshCw } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { ApiError } from '../../api/client';
import { usersApi } from '../../api/endpoints';
import { queryKeys } from '../../api/queries';
import type { ManagedUser, Role, UserChanges } from '../../api/types';
import { useCurrentUser } from '../../auth/AuthContext';
import { ROLE_LABEL } from '../../auth/permissions';
import { Button } from '../../components/ui/Button';
import { Sheet } from '../../components/ui/Sheet';
import { TextField } from '../../components/ui/TextField';
import { useToast } from '../../components/ui/toastContext';
import { firstName } from '../../lib/text';
import { generatePassword, MIN_PASSWORD_LENGTH } from './password';

/** A password shown once, right after it is set. The app never shows it again. */
export interface RevealedPassword {
  name: string;
  email: string;
  password: string;
  isNew: boolean;
}

const ROLE_OPTIONS: { role: Role; description: string }[] = [
  { role: 'admin', description: 'Tudo, inclusive configurar a campanha e os usuários.' },
  { role: 'secretary', description: 'Lança e confirma pedidos, recebe pagamentos.' },
  { role: 'treasurer', description: 'Cobra, recebe pagamentos e registra repasses.' },
  { role: 'coordinator', description: 'Entrega as peças.' },
  { role: 'viewer', description: 'Vê pedidos, cobrança e resumo, sem mudar nada.' },
];

const LAST_ADMIN_MESSAGE = 'Esta é a única pessoa da administração com acesso. Dê esse papel a outra pessoa antes.';

function errorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError && error.code === 'LAST_ADMIN') return LAST_ADMIN_MESSAGE;
  return error instanceof ApiError ? error.message : fallback;
}

function useUsersChanged() {
  const queryClient = useQueryClient();
  return () => void queryClient.invalidateQueries({ queryKey: queryKeys.users });
}

// --- new user ---------------------------------------------------------------

export function NewUserSheet({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (result: RevealedPassword) => void;
}) {
  return (
    <Sheet open={open} onClose={onClose} title="Novo usuário" description="A pessoa entra com o e-mail e a senha abaixo.">
      <NewUserForm onCreated={onCreated} />
    </Sheet>
  );
}

function NewUserForm({ onCreated }: { onCreated: (result: RevealedPassword) => void }) {
  const usersChanged = useUsersChanged();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('secretary');
  const [password, setPassword] = useState(generatePassword);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const errors: Record<string, string> = {};
    if (name.trim().length < 2) errors.name = 'Escreva o nome da pessoa.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) errors.email = 'Confira o e-mail.';
    if (password.length < MIN_PASSWORD_LENGTH) errors.password = `Pelo menos ${MIN_PASSWORD_LENGTH} caracteres.`;
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setSaving(true);
    setError(undefined);
    try {
      const user = await usersApi.create({ name: name.trim(), email: email.trim(), role, password });
      usersChanged();
      onCreated({ name: user.name, email: user.email, password, isNew: true });
    } catch (caught) {
      setSaving(false);
      if (caught instanceof ApiError && Object.keys(caught.fields).length > 0) setFieldErrors(caught.fields);
      else setError(errorMessage(caught, 'Não foi possível criar. Tente de novo.'));
    }
  }

  return (
    <form noValidate onSubmit={(event) => void handleSubmit(event)} className="space-y-5 pt-2 pb-2">
      <TextField
        label="Nome"
        autoComplete="off"
        autoCapitalize="words"
        enterKeyHint="next"
        maxLength={80}
        value={name}
        error={fieldErrors.name}
        onChange={(event) => setName(event.target.value)}
      />
      <TextField
        label="E-mail"
        type="email"
        inputMode="email"
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        enterKeyHint="next"
        value={email}
        error={fieldErrors.email}
        onChange={(event) => setEmail(event.target.value)}
      />
      <RoleField value={role} onChange={setRole} error={fieldErrors.role} />
      <PasswordField value={password} onChange={setPassword} error={fieldErrors.password} />
      {error && <FormAlert message={error} />}
      <Button type="submit" size="lg" fullWidth loading={saving}>
        Criar usuário
      </Button>
    </form>
  );
}

// --- edit user --------------------------------------------------------------

export function EditUserSheet({
  user,
  onClose,
  onPasswordChanged,
}: {
  user: ManagedUser | null;
  onClose: () => void;
  onPasswordChanged: (result: RevealedPassword) => void;
}) {
  return (
    <Sheet open={user !== null} onClose={onClose} title={user?.name ?? ''} description={user?.email}>
      {user && <EditUserForm key={user.id} user={user} onDone={onClose} onPasswordChanged={onPasswordChanged} />}
    </Sheet>
  );
}

type Step = 'edit' | 'password' | 'deactivate';

function EditUserForm({
  user,
  onDone,
  onPasswordChanged,
}: {
  user: ManagedUser;
  onDone: () => void;
  onPasswordChanged: (result: RevealedPassword) => void;
}) {
  const me = useCurrentUser();
  const toast = useToast();
  const usersChanged = useUsersChanged();
  const isMe = user.id === me.id;
  const [step, setStep] = useState<Step>('edit');
  const [name, setName] = useState(user.name);
  const [role, setRole] = useState<Role>(user.role);
  const [password, setPassword] = useState(generatePassword);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);

  const changes: UserChanges = {
    ...(name.trim() !== user.name ? { name: name.trim() } : {}),
    ...(role !== user.role ? { role } : {}),
  };
  const changed = Object.keys(changes).length > 0;

  async function update(payload: UserChanges, done: (updated: ManagedUser) => void) {
    setSaving(true);
    setError(undefined);
    try {
      const updated = await usersApi.update(user.id, payload);
      usersChanged();
      done(updated);
    } catch (caught) {
      setSaving(false);
      if (caught instanceof ApiError && Object.keys(caught.fields).length > 0) setFieldErrors(caught.fields);
      else setError(errorMessage(caught, 'Não foi possível salvar. Tente de novo.'));
    }
  }

  function saveChanges(event: FormEvent) {
    event.preventDefault();
    if (name.trim().length < 2) {
      setFieldErrors({ name: 'Escreva o nome da pessoa.' });
      return;
    }
    void update(changes, () => {
      toast('Alterações salvas');
      onDone();
    });
  }

  function savePassword(event: FormEvent) {
    event.preventDefault();
    if (password.length < MIN_PASSWORD_LENGTH) {
      setFieldErrors({ password: `Pelo menos ${MIN_PASSWORD_LENGTH} caracteres.` });
      return;
    }
    void update({ password }, (updated) => onPasswordChanged({ name: updated.name, email: updated.email, password, isNew: false }));
  }

  function setActive(active: boolean) {
    void update({ active }, (updated) => {
      toast(active ? `${firstName(updated.name)} voltou a ter acesso` : `${firstName(updated.name)} não tem mais acesso`);
      onDone();
    });
  }

  if (step === 'password') {
    return (
      <form noValidate onSubmit={savePassword} className="space-y-5 pt-2 pb-2">
        <p className="text-[15px] text-muted">A senha atual deixa de funcionar e {firstName(user.name)} sai do app em todos os aparelhos.</p>
        <PasswordField value={password} onChange={setPassword} error={fieldErrors.password} />
        {error && <FormAlert message={error} />}
        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" size="lg" onClick={() => setStep('edit')} disabled={saving}>
            Voltar
          </Button>
          <Button type="submit" size="lg" loading={saving}>
            Trocar senha
          </Button>
        </div>
      </form>
    );
  }

  if (step === 'deactivate') {
    return (
      <div className="space-y-5 pt-2 pb-2">
        <p className="text-[16px] leading-snug">
          {firstName(user.name)} sai do app na hora e não consegue mais entrar. O que já lançou continua registrado.
        </p>
        {error && <FormAlert message={error} />}
        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" size="lg" onClick={() => setStep('edit')} disabled={saving}>
            Voltar
          </Button>
          <Button variant="danger" size="lg" loading={saving} onClick={() => setActive(false)}>
            Tirar acesso
          </Button>
        </div>
      </div>
    );
  }

  if (!user.active) {
    return (
      <div className="space-y-5 pt-2 pb-2">
        <p className="text-[16px] leading-snug">
          {firstName(user.name)} está sem acesso. Ao reativar, entra de novo como {ROLE_LABEL[user.role]}, com a senha que já tinha.
        </p>
        {error && <FormAlert message={error} />}
        <Button size="lg" fullWidth loading={saving} onClick={() => setActive(true)}>
          Devolver acesso
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6 pt-2 pb-2">
      <form noValidate onSubmit={saveChanges} className="space-y-5">
        <TextField
          label="Nome"
          autoComplete="off"
          autoCapitalize="words"
          maxLength={80}
          value={name}
          error={fieldErrors.name}
          onChange={(event) => setName(event.target.value)}
        />
        {isMe ? (
          <p className="rounded-2xl bg-fill/70 px-4 py-3 text-[15px] text-muted">
            Você é {ROLE_LABEL[user.role]}. Para mudar o seu papel ou tirar o seu acesso, peça a outra pessoa da administração.
          </p>
        ) : (
          <RoleField value={role} onChange={setRole} error={fieldErrors.role} />
        )}
        {error && <FormAlert message={error} />}
        <Button type="submit" size="lg" fullWidth loading={saving} disabled={!changed}>
          Salvar alterações
        </Button>
      </form>

      <div className="overflow-hidden rounded-2xl bg-fill/60">
        <button
          type="button"
          onClick={() => {
            setError(undefined);
            setStep('password');
          }}
          className="flex min-h-14 w-full items-center gap-3 px-4 text-left text-[17px] transition-colors active:bg-fill"
        >
          <KeyRound aria-hidden className="size-5 text-muted" />
          Trocar senha
        </button>
        {!isMe && (
          <button
            type="button"
            onClick={() => {
              setError(undefined);
              setStep('deactivate');
            }}
            className="flex min-h-14 w-full items-center gap-3 border-t border-line px-4 text-left text-[17px] text-danger transition-colors active:bg-danger-soft"
          >
            Tirar acesso
          </button>
        )}
      </div>
    </div>
  );
}

// --- password shown once ----------------------------------------------------

export function PasswordSheet({ revealed, onClose }: { revealed: RevealedPassword | null; onClose: () => void }) {
  return (
    <Sheet
      open={revealed !== null}
      onClose={onClose}
      title={revealed?.isNew ? 'Usuário criado' : 'Senha trocada'}
      description={revealed && `Passe para ${firstName(revealed.name)} por um canal privado.`}
    >
      {revealed && <PasswordReveal revealed={revealed} onDone={onClose} />}
    </Sheet>
  );
}

function PasswordReveal({ revealed, onDone }: { revealed: RevealedPassword; onDone: () => void }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(revealed.password);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="space-y-5 pt-2 pb-2">
      <div className="rounded-2xl bg-fill/70 p-4">
        <p className="text-[14px] text-muted">E-mail</p>
        <p className="text-[17px] break-all">{revealed.email}</p>
        <p className="mt-3 text-[14px] text-muted">Senha</p>
        <p className="font-mono text-[24px] font-semibold tracking-wider break-all select-all">{revealed.password}</p>
      </div>
      <p className="text-[15px] text-muted">Copie agora: a senha não aparece de novo. Se perder, é só trocar outra vez.</p>
      <div className="grid gap-2">
        <Button
          variant="secondary"
          size="lg"
          fullWidth
          icon={copied ? <Check aria-hidden className="size-5" /> : <Copy aria-hidden className="size-5" />}
          onClick={() => void copy()}
        >
          {copied ? 'Senha copiada' : 'Copiar senha'}
        </Button>
        <Button size="lg" fullWidth onClick={onDone}>
          Pronto
        </Button>
      </div>
      <span className="sr-only" aria-live="polite">
        {copied ? 'Senha copiada' : ''}
      </span>
    </div>
  );
}

// --- fields -----------------------------------------------------------------

function RoleField({ value, onChange, error }: { value: Role; onChange: (role: Role) => void; error?: string }) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-[15px] font-medium">Papel</legend>
      <div className="overflow-hidden rounded-2xl border border-line bg-surface">
        {ROLE_OPTIONS.map((option) => (
          <label
            key={option.role}
            className={`flex min-h-14 cursor-pointer items-center gap-3 border-b border-line px-4 py-2.5 last:border-0 ${value === option.role ? 'bg-brand-soft/60' : ''}`}
          >
            <input
              type="radio"
              name="role"
              value={option.role}
              checked={value === option.role}
              onChange={() => onChange(option.role)}
              className="size-5 shrink-0 accent-[var(--app-brand)]"
            />
            <span className="min-w-0 flex-1">
              <span className="block text-[16px] font-semibold">{ROLE_LABEL[option.role]}</span>
              <span className="block text-[14px] text-muted">{option.description}</span>
            </span>
          </label>
        ))}
      </div>
      {error && <p className="mt-1.5 text-[14px] text-danger">{error}</p>}
    </fieldset>
  );
}

/** Comes filled with a generated password; the admin may type another one. */
function PasswordField({ value, onChange, error }: { value: string; onChange: (value: string) => void; error?: string }) {
  return (
    <div>
      <TextField
        label="Senha"
        autoComplete="new-password"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        value={value}
        error={error}
        hint={`Gerada automaticamente. Pode trocar por outra com ${MIN_PASSWORD_LENGTH} ou mais caracteres.`}
        onChange={(event) => onChange(event.target.value)}
        className="[&_input]:font-mono [&_input]:tracking-wide"
      />
      <button
        type="button"
        onClick={() => onChange(generatePassword())}
        className="mt-1 -ml-1 inline-flex min-h-11 items-center gap-1.5 rounded-xl px-2 text-[15px] font-semibold text-brand dark:text-accent"
      >
        <RefreshCw aria-hidden className="size-4" />
        Gerar outra
      </button>
    </div>
  );
}

function FormAlert({ message }: { message: string }) {
  return (
    <p role="alert" className="rounded-2xl bg-danger-soft px-4 py-3 text-[15px] leading-snug text-danger">
      {message}
    </p>
  );
}
