// Açılış sahnesinin çizicisi: bağımlılıksız WebGL2. Katmanlar (işaret, koridor, kapılar…) nokta dizileri olarak
// yüklenir (scene.ts), her kare tek bir `Frame` ile çizilir: arka ışık katmanı → noktalar → öndeki beyaz.
// Karışım ön çarpılmış alfadır; toplamsal ışık için alfa sıfıra çekilir (aynı karışım kipi).
import { DOT_FS, DOT_VS, LIGHT_FS, LIGHT_VS } from './shaders';
import { CORRIDOR_PERIOD, DUST, FAR, STRIDE } from './scene';

export type Rgb = readonly [number, number, number];

export interface Palette {
  /** Yanık LED (gece temasının başlık rengi). */
  neutral: Rgb;
  accent: Rgb;
  cool: Rgb;
  /** Açılışın sonundaki sis beyazı. */
  mist: Rgb;
  /** Koridorun derin siyahı. */
  black: Rgb;
}

export type LayerName = 'far' | 'walls' | 'gates' | 'dust' | 'mark' | 'sparks';

/** Bir karenin bütün girdileri. Uzunluklar CSS pikseli, derinlikler timeline.ts birimi. */
export interface Frame {
  time: number;
  focal: number;
  camX: number;
  camY: number;
  camZ: number;
  yaw: number;
  pitch: number;
  /** İz boyu (derinlik). */
  streak: number;
  /** İşaretin merkezi (sahne ortasına göre) ve bir görünüm kutusu biriminin pikseli. */
  markX: number;
  markY: number;
  markUnit: number;
  /** T'nin gövdesinin yanma düzeyi (0-1). */
  tee: number;
  /** İşaretin dağılması (0-1), ışığın değmesinden beri geçen süre (sn), sıra çarpanı, hepsi yanık mı. */
  fly: number;
  sinceTouch: number;
  orderSpan: number;
  lit: boolean;
  /** Koridorun görünürlüğü, kesitinin yarı ölçüsü, başladığı ve bittiği derinlik. */
  corridor: number;
  halfX: number;
  halfY: number;
  from: number;
  to: number;
  /** Kapıların derinliği (en çok dört; kullanılmayan çok uzakta) ve kanat kayması. */
  stops: readonly [number, number, number, number];
  door: number;
  /** Uzak alan ve toz noktalarının çizilen oranı (yavaş cihazda azalır). */
  detail: number;
  column: readonly [number, number, number, number];
  pool: readonly [number, number, number];
  ring: readonly [number, number, number, number];
  vp: readonly [number, number, number, number];
  veil: number;
  warm: number;
  /** Beyaza açılış: merkez, yarıçap, geçiş genişliği (yarıçap 0 ise çizilmez). */
  white: readonly [number, number, number, number];
}

export interface Renderer {
  /** Yazılım çizici mi (hızlandırmasız): sahne düşük çözünürlükte başlar. */
  readonly software: boolean;
  resize(width: number, height: number, ratio: number): void;
  layer(name: LayerName, data: Float32Array): void;
  draw(frame: Frame): void;
  destroy(): void;
}

function compile(gl: WebGL2RenderingContext, vs: string, fs: string): WebGLProgram {
  const program = gl.createProgram()!;
  for (const [type, source] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'shader');
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'link');
  return program;
}

function locate<T extends string>(gl: WebGL2RenderingContext, program: WebGLProgram, names: readonly T[]) {
  return Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(program, `u_${n}`)])) as Record<T, WebGLUniformLocation | null>;
}

/** Kapıların görünür kaldığı en uzak derinlik: önde üç kapı iç içe çerçeve olarak seçilir. */
const GATE_REACH = 14;
/** Katmanların kamera çarpanı: uzak alan ağır, toz hızlı akar (duvarlar 1). */
const FAR_PACE = 0.4;
const DUST_PACE = 1.5;

const DOT_UNIFORMS = [
  'view', 'focal', 'cam', 'rot', 'time', 'px', 'kind', 'scale', 'off', 'size', 'z', 'span', 'streak', 'gain', 'stops',
  'mark', 'tee', 'door', 'look', 'tint', 'neutral', 'accent',
] as const;
const LIGHT_UNIFORMS = [
  'res', 'px', 'pass', 'time', 'pitch', 'col', 'pool', 'ring', 'vp', 'veil', 'warm', 'white', 'accent', 'cool', 'neutral',
  'mist', 'black',
] as const;

/** Tuvalde WebGL2 bağlamı kurar. Kurulamazsa (bağlam yok, gölgelendirici derlenmedi) null döner. */
export function createRenderer(canvas: HTMLCanvasElement, palette: Palette, pitch: number): Renderer | null {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false, stencil: false, premultipliedAlpha: true, powerPreference: 'high-performance' });
  if (!gl) return null;

  let dots: WebGLProgram;
  let light: WebGLProgram;
  try {
    dots = compile(gl, DOT_VS, DOT_FS);
    light = compile(gl, LIGHT_VS, LIGHT_FS);
  } catch {
    return null;
  }
  const du = locate(gl, dots, DOT_UNIFORMS);
  const lu = locate(gl, light, LIGHT_UNIFORMS);

  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const name = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  const software = /swiftshader|llvmpipe|software|basic render/i.test(name);

  const corners = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, corners);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

  interface Layer { vao: WebGLVertexArrayObject; buffer: WebGLBuffer; count: number }
  const layers = new Map<LayerName, Layer>();
  const bytes = STRIDE * 4;

  let width = 1;
  let height = 1;
  let ratio = 1;

  gl.disable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.clearColor(0, 0, 0, 0);

  const drawLayer = (name: LayerName, share = 1) => {
    const l = layers.get(name);
    const count = l ? Math.floor(l.count * share) : 0;
    if (!l || count < 1) return;
    gl.bindVertexArray(l.vao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
  };

  return {
    software,
    resize(w, h, r) {
      width = Math.max(1, w);
      height = Math.max(1, h);
      ratio = r;
      const bw = Math.max(1, Math.round(width * r));
      const bh = Math.max(1, Math.round(height * r));
      if (canvas.width !== bw || canvas.height !== bh) {
        canvas.width = bw;
        canvas.height = bh;
      }
    },
    layer(name, data) {
      let l = layers.get(name);
      if (!l) {
        const vao = gl.createVertexArray()!;
        const buffer = gl.createBuffer()!;
        gl.bindVertexArray(vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, corners);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        ([[1, 3, 0], [2, 4, 12], [3, 2, 28]] as const).forEach(([index, size, offset]) => {
          gl.enableVertexAttribArray(index);
          gl.vertexAttribPointer(index, size, gl.FLOAT, false, bytes, offset);
          gl.vertexAttribDivisor(index, 1);
        });
        gl.bindVertexArray(null);
        l = { vao, buffer, count: 0 };
        layers.set(name, l);
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, l.buffer);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      l.count = data.length / STRIDE;
    },
    draw(f) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT);

      // Arka ışık katmanı.
      gl.useProgram(light);
      gl.bindVertexArray(null);
      gl.uniform2f(lu.res, canvas.width, canvas.height);
      gl.uniform1f(lu.px, ratio);
      gl.uniform1f(lu.time, f.time);
      gl.uniform1f(lu.pitch, pitch);
      gl.uniform3fv(lu.accent, palette.accent);
      gl.uniform3fv(lu.cool, palette.cool);
      gl.uniform3fv(lu.neutral, palette.neutral);
      gl.uniform3fv(lu.mist, palette.mist);
      gl.uniform3fv(lu.black, palette.black);
      const cx = width / 2;
      const cy = height / 2;
      gl.uniform4f(lu.col, cx + f.column[0], cy + f.column[1], cy + f.column[2], f.column[3]);
      gl.uniform3f(lu.pool, cx + f.pool[0], cy + f.pool[1], f.pool[2]);
      gl.uniform4f(lu.ring, cx + f.ring[0], cy + f.ring[1], f.ring[2], f.ring[3]);
      gl.uniform4f(lu.vp, cx + f.vp[0], cy + f.vp[1], f.vp[2], f.vp[3]);
      gl.uniform1f(lu.veil, f.veil);
      gl.uniform1f(lu.warm, f.warm);
      gl.uniform1i(lu.pass, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      // Noktalar.
      gl.useProgram(dots);
      gl.uniform2f(du.view, width, height);
      gl.uniform1f(du.focal, f.focal);
      gl.uniform3f(du.cam, f.camX, f.camY, f.camZ);
      gl.uniform4f(du.rot, Math.cos(f.yaw), Math.sin(f.yaw), Math.cos(f.pitch), Math.sin(f.pitch));
      gl.uniform1f(du.time, f.time);
      gl.uniform1f(du.px, ratio);
      gl.uniform4fv(du.stops, f.stops);
      gl.uniform4f(du.mark, f.fly, f.sinceTouch, f.orderSpan, f.lit ? 1 : 0);
      gl.uniform1f(du.tee, f.tee);
      gl.uniform3fv(du.neutral, palette.neutral);
      gl.uniform3fv(du.accent, palette.accent);
      gl.uniform1f(du.door, f.door);

      if (f.corridor > 0.002) {
        gl.uniform1i(du.kind, 1);
        gl.uniform2f(du.scale, f.halfX, f.halfY);
        gl.uniform2f(du.off, 0, 0);
        gl.uniform1f(du.size, 1);

        // Uzak alan: koridorun dışında, kameranın hareketini %40 alır (ağır akar).
        if (f.detail > 0) {
          gl.uniform2f(du.span, -1e6, 1e6);
          gl.uniform4f(du.z, FAR.period, FAR_PACE, 0.012, FAR.period * 0.9);
          gl.uniform1f(du.streak, f.streak * FAR_PACE);
          gl.uniform1f(du.gain, f.corridor * 0.7);
          gl.uniform4f(du.look, 0, 0.3, 0, 1);
          gl.uniform1f(du.tint, 0.5);
          drawLayer('far', f.detail);
        }

        // Koridor duvarları (orta katman): LED hücreleri, akan paketler, durak ışığı.
        gl.uniform2f(du.span, f.from, f.to);
        gl.uniform4f(du.z, CORRIDOR_PERIOD, 1, 0, CORRIDOR_PERIOD * 0.92);
        gl.uniform1f(du.streak, f.streak);
        gl.uniform1f(du.gain, f.corridor);
        gl.uniform4f(du.look, 1, 0, 1, 0.35);
        gl.uniform1f(du.tint, 1);
        drawLayer('walls');

        // Kapılar: çerçeve ve glif (konum piksel; derinlik kapının sırasından).
        gl.uniform1i(du.kind, 2);
        gl.uniform2f(du.scale, 1, 1);
        gl.uniform4f(du.z, 1, 1, 0, GATE_REACH);
        gl.uniform4f(du.look, 0, 0, 1, 0.2);
        drawLayer('gates');

        // Toz (yakın katman): kameranın hareketini 1,5 kat alır ve kendiliğinden de süzülür.
        if (f.detail > 0) {
          gl.uniform1i(du.kind, 1);
          gl.uniform2f(du.scale, f.halfX, f.halfY);
          gl.uniform2f(du.span, -1e6, 1e6);
          gl.uniform4f(du.z, DUST.period, DUST_PACE, 0.05, DUST.period * 0.85);
          gl.uniform1f(du.streak, f.streak * DUST_PACE);
          gl.uniform1f(du.gain, f.corridor * 0.6);
          gl.uniform4f(du.look, 0, 0.5, 0, 1);
          gl.uniform1f(du.tint, 0.5);
          drawLayer('dust', f.detail);
        }
      }

      // İşaret.
      if (f.camZ < 1.2) {
        gl.uniform1i(du.kind, 0);
        gl.uniform2f(du.scale, f.markUnit, f.markUnit);
        gl.uniform2f(du.off, f.markX, f.markY);
        gl.uniform1f(du.size, f.markUnit);
        gl.uniform4f(du.z, 1, 1, 0, 1e6);
        gl.uniform1f(du.streak, 0);
        gl.uniform1f(du.gain, 1);
        gl.uniform4f(du.look, 0, 0, 0, 0);
        gl.uniform1f(du.tint, 0);
        drawLayer('mark');
      }

      // Öndeki beyaz.
      if (f.white[2] > 0.5) {
        gl.useProgram(light);
        gl.bindVertexArray(null);
        gl.uniform4f(lu.white, cx + f.white[0], cy + f.white[1], f.white[2], f.white[3]);
        gl.uniform1i(lu.pass, 1);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
    },
    destroy() {
      for (const l of layers.values()) {
        gl.deleteBuffer(l.buffer);
        gl.deleteVertexArray(l.vao);
      }
      layers.clear();
      gl.deleteBuffer(corners);
      gl.deleteProgram(dots);
      gl.deleteProgram(light);
    },
  };
}
