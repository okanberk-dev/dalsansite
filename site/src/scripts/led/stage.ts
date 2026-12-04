// LED sahnesi (LedStage.astro): cihaz ayağının üstünde imlece doğru döner. Sağa sola dönme en çok
// ±SWIVEL.turn, öne arkaya eğilme ±SWIVEL.nod derecedir; `data-lean="soft"` ikisini de kısar. İmleç cihazdan
// uzaklaştıkça dönme azalır ve SWIVEL.range kadar ötede sıfırlanır: sayfanın öbür ucundaki imleç cihazı oynatmaz.
// Dokunmatikte kurulmaz; hareket azaltmada ve cihaz görünmezken çalışmaz.
import { REDUCED_QUERY, SWIVEL, TOUCH_QUERY } from './constants';
import { clamp } from './effects';
import { onPointer, pointer } from './pointer';

const reduced = matchMedia(REDUCED_QUERY);
const mounted = new Map<HTMLElement, () => void>();

function mount(stage: HTMLElement): () => void {
  const gain = stage.dataset.lean === 'soft' ? SWIVEL.soft : 1;
  let raf = 0;
  let visible = false;

  const update = () => {
    raf = 0;
    const box = stage.getBoundingClientRect();
    // İmlecin cihaz merkezine uzaklığı, cihazın yarı ölçüsü biriminde: kenarda ±1.
    const x = (pointer.x - box.left - box.width / 2) / (box.width / 2 || 1);
    const y = (pointer.y - box.top - box.height / 2) / (box.height / 2 || 1);
    const away = Math.max(Math.abs(x), Math.abs(y)) - 1;
    const presence = clamp(1 - away / (2 * SWIVEL.range));
    stage.style.setProperty('--led-turn', `${(clamp(x, -1, 1) * SWIVEL.turn * gain * presence).toFixed(2)}deg`);
    stage.style.setProperty('--led-nod', `${(-clamp(y, -1, 1) * SWIVEL.nod * gain * presence).toFixed(2)}deg`);
  };
  const request = () => {
    if (visible && !reduced.matches && !raf) raf = requestAnimationFrame(update);
  };
  const io = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    request();
  });
  io.observe(stage);
  const off = onPointer(request);
  return () => {
    cancelAnimationFrame(raf);
    off();
    io.disconnect();
  };
}

/** Sayfadaki sahneleri kurar. Dokunmatik cihazda dönme yoktur. */
export function mountAll(root: ParentNode = document): void {
  if (matchMedia(TOUCH_QUERY).matches) return;
  for (const [stage, unmount] of mounted)
    if (!stage.isConnected) {
      unmount();
      mounted.delete(stage);
    }
  for (const stage of root.querySelectorAll<HTMLElement>('[data-led-stage]'))
    if (!mounted.has(stage)) mounted.set(stage, mount(stage));
}

mountAll();
document.addEventListener('astro:page-load', () => mountAll());
