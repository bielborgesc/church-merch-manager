import { useRef, useState, type ChangeEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ImagePlus } from 'lucide-react';
import { ApiError, apiFileUrl } from '../../api/client';
import { campaignApi } from '../../api/endpoints';
import { queryKeys } from '../../api/queries';
import type { Campaign } from '../../api/types';
import { Button } from '../../components/ui/Button';

const ACCEPTED_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const MAX_BYTES = 1024 * 1024;

/**
 * The logo has its own endpoint (multipart), so it is saved on pick, apart from
 * the rest of the form. The checks here only save a round trip; the backend
 * validates the real file.
 */
export function LogoPicker({ campaign }: { campaign: Campaign }) {
  const queryClient = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<'upload' | 'remove' | null>(null);
  const [error, setError] = useState<string>();
  const logoUrl = campaign.branding.logoUrl;

  async function run(action: 'upload' | 'remove', request: () => Promise<Campaign>) {
    setBusy(action);
    setError(undefined);
    try {
      queryClient.setQueryData(queryKeys.campaign, await request());
    } catch (caught) {
      setError(caught instanceof ApiError ? (Object.values(caught.fields)[0] ?? caught.message) : 'Não foi possível salvar a imagem.');
    } finally {
      setBusy(null);
    }
  }

  function handlePick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = ''; // lets the same file be picked again after an error
    if (!file) return;
    if (!ACCEPTED_TYPES.includes(file.type)) return setError('Use uma imagem PNG, JPG ou WebP.');
    if (file.size > MAX_BYTES) return setError('A imagem pode ter até 1 MB.');
    void run('upload', () => campaignApi.uploadLogo(file));
  }

  return (
    <div>
      <p className="mb-1.5 text-[15px] font-medium">Logo</p>
      <div className="flex items-center gap-4">
        <div className="grid size-18 shrink-0 place-items-center overflow-hidden rounded-2xl border border-line bg-fill">
          {logoUrl ? (
            <img src={apiFileUrl(logoUrl)} alt={`Logo de ${campaign.branding.organizationName}`} className="size-full object-contain p-1.5" />
          ) : (
            <ImagePlus aria-hidden className="size-7 text-muted" />
          )}
        </div>
        <div className="flex min-w-0 flex-wrap gap-2">
          <Button variant="secondary" loading={busy === 'upload'} disabled={busy !== null} onClick={() => input.current?.click()}>
            {logoUrl ? 'Trocar' : 'Escolher imagem'}
          </Button>
          {logoUrl && (
            <Button variant="ghost" loading={busy === 'remove'} disabled={busy !== null} onClick={() => void run('remove', campaignApi.removeLogo)}>
              Remover
            </Button>
          )}
        </div>
        <input ref={input} type="file" accept={ACCEPTED_TYPES.join(',')} className="sr-only" tabIndex={-1} aria-hidden onChange={handlePick} />
      </div>
      <p role={error ? 'alert' : undefined} className={`mt-1.5 text-[14px] ${error ? 'text-danger' : 'text-muted'}`}>
        {error ?? 'PNG, JPG ou WebP, até 1 MB. Vai no menu e no PDF. Salva na hora.'}
      </p>
    </div>
  );
}
