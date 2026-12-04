// Button.astro'nun istemci tarafı (tek dinleyici, olay yetkilendirmeli):
//   1. Silme dalgası imlecin düğmeye girdiği noktadan yayılsın diye --pointer-x / --pointer-y yazılır.
//   2. Etiket üzerine gelince harf harf yeniden yazılır: 26 ms'de bir harf yerine oturur, kalanlar rastgele
//      küçük harfle dolar. Hareket azaltılmışsa çalışmaz. Betik yoksa düğme eksiksiz çalışır.
const LETTERS = 'abcdefghijknopqrstuvxyz';
const STEP_MS = 26;
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const timers = new WeakMap<Element, number>();
const labels = new WeakMap<Element, string>();

function track(btn: HTMLElement, e: PointerEvent) {
  const r = btn.getBoundingClientRect();
  btn.style.setProperty('--pointer-x', `${e.clientX - r.left}px`);
  btn.style.setProperty('--pointer-y', `${e.clientY - r.top}px`);
}

function scramble(btn: HTMLElement) {
  const el = btn.querySelector<HTMLElement>('[data-button-label]');
  const node = el?.firstChild;
  // Etiket düz metin değilse (içinde öğe varsa) dokunulmaz.
  if (!el || !(node instanceof Text) || el.childNodes.length !== 1) return;
  clearInterval(timers.get(el));
  if (calm.matches) return;
  const full = labels.get(el) ?? node.data;
  labels.set(el, full);
  const chars = [...full];
  let shown = 0;
  const id = window.setInterval(() => {
    shown += 1;
    if (shown >= chars.length || !el.isConnected) {
      clearInterval(id);
      node.data = full;
      return;
    }
    node.data = chars.map((ch, i) => (ch === ' ' || i < shown ? ch : LETTERS[Math.floor(Math.random() * LETTERS.length)])).join('');
  }, STEP_MS);
  timers.set(el, id);
}

const buttonOf = (t: EventTarget | null) => (t instanceof Element ? t.closest<HTMLElement>('[data-button]') : null);

// pointerenter köpürmez; pointerover + "aynı düğmenin içinden mi geldi" denetimi aynı işi görür.
document.addEventListener('pointerover', (e) => {
  const btn = buttonOf(e.target);
  if (!btn || (e.relatedTarget instanceof Node && btn.contains(e.relatedTarget))) return;
  if (btn.dataset.button === 'wipe') track(btn, e);
  scramble(btn);
});
document.addEventListener(
  'pointermove',
  (e) => {
    const btn = buttonOf(e.target);
    if (btn && btn.dataset.button === 'wipe') track(btn, e);
  },
  { passive: true },
);
