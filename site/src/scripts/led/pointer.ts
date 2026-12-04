// Ortak altyapı: tek bir imleç dinleyicisi, yalnız görünürken çalışan kare döngüsü ve imleç ısınması izleyicisi.
// Sayfadaki bütün LED ekranlar ve sahneler aynı pointermove/scroll dinleyicisini paylaşır.
import { LIGHT, PACE, WARM } from './constants';
import { approach } from './effects';

/** İmlecin son konumu (görünüm alanı pikseli). Henüz oynamadıysa çok uzakta sayılır. */
export const pointer = { x: -1e5, y: -1e5 };

const listeners = new Set<() => void>();
const tell = () => listeners.forEach((fn) => fn());
const onMove = (e: PointerEvent) => {
  pointer.x = e.clientX;
  pointer.y = e.clientY;
  tell();
};

/** İmleç oynadığında ya da sayfa kaydığında haber verir. Dönen işlev kaydı siler. */
export function onPointer(fn: () => void): () => void {
  if (!listeners.size) {
    addEventListener('pointermove', onMove, { passive: true });
    addEventListener('scroll', tell, { passive: true });
  }
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
    if (listeners.size) return;
    removeEventListener('pointermove', onMove);
    removeEventListener('scroll', tell);
  };
}

export interface FrameLoop {
  /** Döngü durmuşsa yeniden başlatır (öğe görünmüyorsa görününce başlar). */
  kick(): void;
  stop(): void;
}

/**
 * Öğe görünürken çalışan kare döngüsü. `frame` doğru döndükçe sürer; yanlış dönünce durur ve `kick` ile yeniden
 * başlar. Görünümden çıkan öğe çizilmez; yeniden görününce bir kare çalışır.
 */
export function frameLoop(el: Element, frame: (now: number, dt: number) => boolean): FrameLoop {
  let raf = 0;
  let last = 0;
  let visible = false;
  const tick = (now: number) => {
    raf = 0;
    const dt = last ? Math.min(PACE.maxGap, (now - last) / 1000) : 0;
    last = now;
    if (frame(now, dt) && visible) raf = requestAnimationFrame(tick);
    else last = 0;
  };
  const kick = () => {
    if (!raf && visible) raf = requestAnimationFrame(tick);
  };
  const io = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) return kick();
    cancelAnimationFrame(raf);
    raf = 0;
    last = 0;
  });
  io.observe(el);
  return {
    kick,
    stop() {
      io.disconnect();
      cancelAnimationFrame(raf);
    },
  };
}

export interface Warmth {
  /** Isınmanın merkezi (hücre birimi) ve gücü (0-1). */
  x: number;
  y: number;
  amount: number;
}

/** İmleci izleyen ısınma noktası. İmleç ekrana WARM.margin hücre yaklaşınca belirir, uzaklaşınca söner. */
export function warmthTracker() {
  const spot: Warmth = { x: 0, y: 0, amount: 0 };
  let aimX = 0;
  let aimY = 0;
  let placed = false;
  let over = false;
  return {
    spot,
    /** İmleç tam ekranın üstünde mi (glif sahnesini oynatır). */
    get over() {
      return over;
    },
    /** Bir kare ilerletir; nokta hâlâ hareket ediyorsa doğru döner. */
    step(box: DOMRect, cols: number, rows: number, dt: number, instant: boolean): boolean {
      const pitch = box.width / cols || 1;
      const x = (pointer.x - box.left) / pitch;
      const y = (pointer.y - box.top) / pitch;
      const near = x > -WARM.margin && x < cols + WARM.margin && y > -WARM.margin && y < rows + WARM.margin;
      over = x >= 0 && x <= cols && y >= 0 && y <= rows;
      if (near) {
        aimX = x;
        aimY = y;
        if (!placed) [spot.x, spot.y, placed] = [x, y, true];
      }
      const follow = approach(WARM.followMs, dt, instant);
      spot.x += (aimX - spot.x) * follow;
      spot.y += (aimY - spot.y) * follow;
      spot.amount += (+near - spot.amount) * approach(WARM.fadeMs, dt, instant);
      if (!near && spot.amount < LIGHT.floor) {
        spot.amount = 0;
        placed = false;
        return false;
      }
      const settled =
        Math.abs(aimX - spot.x) < LIGHT.floor && Math.abs(aimY - spot.y) < LIGHT.floor && Math.abs(+near - spot.amount) < LIGHT.floor;
      return !settled;
    },
  };
}
