import { APP_CONFIG } from '../../config/app';

export function SplashScreen() {
  return (
    <div role="status" aria-label="Abrindo" className="grid min-h-dvh place-items-center">
      <img src={APP_CONFIG.appIconUrl} alt="" className="size-16 animate-pulse object-contain motion-reduce:animate-none" />
    </div>
  );
}
