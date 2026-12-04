// Ana sayfa açılışı (src/components/home/Hero.astro). Hangi düzenin geçerli olduğuna burada karar verilir ve
// köke `data-mode` yazılır:
//   live   - hareket serbest, WebGL2 kuruldu (telefon dahil her genişlikte): yapışkan sahne, kaydırmayla ilerleyen
//            koridor (live.ts).
//   static - hareket azaltılmış, WebGL2 yok, bağlam kayboldu ya da cihaz sahneyi çizemiyor: işaret,
//            başlık ve cümle listesi alt alta durur (CSS; betik yoksa da bu düzen görünür).
// Hareket tercihi değişince düzen de değişir.
import { dropRenderer, startLive, type Live } from './live';

const CALM = '(prefers-reduced-motion: reduce)';

const root = document.querySelector<HTMLElement>('[data-opening]');
if (root) boot(root);

function boot(root: HTMLElement) {
  const stage = root.querySelector<HTMLElement>('[data-opening-stage]');
  const canvas = root.querySelector<HTMLCanvasElement>('[data-opening-canvas]');
  if (!stage || !canvas) {
    root.dataset.mode = 'static';
    return;
  }
  const calm = matchMedia(CALM);
  let live: Live | null = null;
  let broken = false;

  const sync = () => {
    const want = !calm.matches && !broken && 'IntersectionObserver' in window && 'ResizeObserver' in window;
    if (want && !live) {
      live = startLive({
        root,
        stage,
        canvas,
        onStuck: () => {
          broken = true;
          sync();
        },
      });
      if (!live) broken = true;
    } else if (!want && live) {
      live.stop();
      live = null;
    }
    root.dataset.mode = live ? 'live' : 'static';
  };

  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    dropRenderer();
    broken = true;
    sync();
  });
  canvas.addEventListener('webglcontextrestored', () => {
    broken = false;
    sync();
  });
  calm.addEventListener('change', sync);
  sync();
}
