// "Şu an görünür olmalı mı?" kararı: üst çubuk ve dock aynı kuralla açılıp kapanır.
// Görünür sayılır: (1) fare belirlenen bölgedeyse, (2) son 2,6 sn içinde yukarı kaydırıldıysa,
// (3) çağıranın verdiği zorunlu koşul doğruysa (ör. sayfanın tepesindeyiz). Aşağı kaydırmak (2)'yi hemen bitirir.
const HOLD_MS = 2600;

export function presence(
  nearPointer: (x: number, y: number) => boolean,
  forced: () => boolean,
  onChange: (shown: boolean) => void,
): void {
  let lastY = window.scrollY;
  let pointerNear = false;
  let holdUntil = 0;
  let timer = 0;
  let state: boolean | null = null;

  const update = () => {
    const shown = pointerNear || performance.now() < holdUntil || forced();
    if (shown !== state) {
      state = shown;
      onChange(shown);
    }
  };
  const onScroll = () => {
    const y = window.scrollY;
    if (y < lastY) {
      holdUntil = performance.now() + HOLD_MS;
      window.clearTimeout(timer);
      timer = window.setTimeout(update, HOLD_MS + 20);
    } else if (y > lastY) {
      holdUntil = 0;
    }
    lastY = y;
    update();
  };
  const onMove = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return;
    const near = nearPointer(e.clientX, e.clientY);
    if (near !== pointerNear) {
      pointerNear = near;
      update();
    }
  };

  update();
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('pointermove', onMove, { passive: true });
}
