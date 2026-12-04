// Kart kapağının perdesi: [data-case-media] kutusu görünüme girince bir kez `.is-revealed` alır,
// CSS perdeyi yukarı çeker (CaseCard.astro). Referanstaki eşik: görünümün üst ve altından %15 içeride.
// JS yoksa perde hiç inmez (.js sınıfına bağlı); hareket azaltmada geçiş CSS'te kapalıdır.
const boxes = document.querySelectorAll<HTMLElement>('[data-case-media]:not(.is-revealed)');

if (boxes.length) {
  if (!('IntersectionObserver' in window)) {
    boxes.forEach((box) => box.classList.add('is-revealed'));
  } else {
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add('is-revealed');
          io.unobserve(entry.target);
        }
      },
      { rootMargin: '-15% 0px' },
    );
    boxes.forEach((box) => io.observe(box));
  }
}

export {};
