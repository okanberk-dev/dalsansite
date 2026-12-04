// ServicesShowcase.astro'nun davranışı: yapışkan liste + glifi değişen LED cihaz.
//   • Görünümün yatay orta çizgisinden geçen satır etkin olur (IntersectionObserver, üstten ve alttan %50 pay).
//   • Etkin satır: data-on; nokta rayında aria-current="step", geçilen noktalarda data-done; etiketlerde
//     aria-pressed. LED cihazın kökünde data-glyph / data-label değişir, ekran tarama çizgisiyle geçer.
//   • İmleç etkin satırın üzerindeyken cihazın efekti oynar (data-play).
//   • Nokta ya da etiket: geniş ekranda satırı görünümün ortasına kaydırır (hareket azaltılmışsa anında),
//     dar ekranda (≤767 px, satırlar tek tek gösterilir) doğrudan o satıra geçer.
// Referans bloğu: StickySteps.
const NARROW_QUERY = '(max-width: 767px)';
const REDUCED_QUERY = '(prefers-reduced-motion: reduce)';

const narrow = matchMedia(NARROW_QUERY);
const reduced = matchMedia(REDUCED_QUERY);
const mounted = new WeakSet<HTMLElement>();

function mount(root: HTMLElement) {
  const steps = [...root.querySelectorAll<HTMLElement>('[data-showcase-step]')];
  const dots = [...root.querySelectorAll<HTMLButtonElement>('[data-showcase-dot]')];
  const tabs = [...root.querySelectorAll<HTMLButtonElement>('[data-showcase-tab]')];
  const device = root.querySelector<HTMLElement>('[data-led-device]');
  if (!steps.length) return;

  let active = Math.max(steps.findIndex((step) => step.hasAttribute('data-on')), 0);
  let hovered = -1;

  const render = () => {
    steps.forEach((step, i) => step.toggleAttribute('data-on', i === active));
    dots.forEach((dot, i) => {
      if (i === active) dot.setAttribute('aria-current', 'step');
      else dot.removeAttribute('aria-current');
      dot.toggleAttribute('data-done', i < active);
    });
    tabs.forEach((tab, i) => tab.setAttribute('aria-pressed', String(i === active)));
    if (!device) return;
    const { glyph, label } = steps[active].dataset;
    if (glyph && device.dataset.glyph !== glyph) {
      if (label) device.dataset.label = label;
      device.dataset.glyph = glyph;
    }
    const play = String(hovered === active);
    if ((device.dataset.play ?? 'false') !== play) device.dataset.play = play;
  };
  const show = (index: number) => {
    if (index === active || !steps[index]) return;
    active = index;
    render();
  };

  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) if (entry.isIntersecting) show(steps.indexOf(entry.target as HTMLElement));
      },
      { rootMargin: '-50% 0px -50% 0px' },
    );
    steps.forEach((step) => io.observe(step));
  }

  const pick = (index: number) => {
    if (narrow.matches) return show(index);
    steps[index]?.scrollIntoView({ block: 'center', behavior: reduced.matches ? 'auto' : 'smooth' });
  };
  dots.forEach((dot, i) => dot.addEventListener('click', () => pick(i)));
  tabs.forEach((tab, i) => tab.addEventListener('click', () => pick(i)));

  steps.forEach((step, i) => {
    step.addEventListener('pointerenter', () => {
      hovered = i;
      render();
    });
    step.addEventListener('pointerleave', () => {
      hovered = -1;
      render();
    });
  });

  render();
}

/** Sayfadaki vitrinleri kurar. Yinelenen çağrı zararsızdır. */
export function mountAll(scope: ParentNode = document): void {
  for (const root of scope.querySelectorAll<HTMLElement>('[data-showcase]')) {
    if (mounted.has(root)) continue;
    mounted.add(root);
    mount(root);
  }
}

mountAll();
document.addEventListener('astro:page-load', () => mountAll());
