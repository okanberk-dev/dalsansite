// Açılış sahnesinin gölgelendiricileri (WebGL2, GLSL ES 3.00). İki program:
//   DOT   - bütün noktalar: örneklenmiş dörtgen, perspektif izdüşümü köşe gölgelendiricisinde. Nokta, kameranın
//           az önceki konumundaki yeriyle şimdiki yeri arasında bir kapsül olarak çizilir: kamera hızlanınca kısa bir
//           ışık izine uzar, durunca yuvarlak noktaya (ya da yuvarlatılmış kare LED hücresine) döner.
//   LIGHT - tam ekran ışık katmanı: arkada sahne perdesi, ışık sütunu, işaretin altındaki parıltı, zemin noktalarına
//           yayılan halka ve kaçış noktasının ışığı; önde sis beyazına açılış.
// Çıktı ön çarpılmış alfadır; tuval saydamdır, gece zemin ve 8 px nokta ızgarası CSS'ten gelir.
// Özgün tasarım: algoritma ve katsayılar bu sahne için yazıldı.

export const DOT_VS = /* glsl */ `#version 300 es
precision highp float;

layout(location = 0) in vec2 a_corner;
layout(location = 1) in vec3 a_p;
layout(location = 2) in vec4 a_q;
layout(location = 3) in vec2 a_r;

uniform vec2 u_view;      // sahne (CSS px)
uniform float u_focal;    // bir derinlik birimi kaç px
uniform vec3 u_cam;       // x, y (px), z (derinlik)
uniform vec4 u_rot;       // cos/sin sapma, cos/sin yunuslama
uniform float u_time;
uniform float u_px;       // tuval pikseli / CSS pikseli
uniform int u_kind;       // 0 işaret, 1 sarılan alan (duvar, uzak alan, toz), 2 kapı, 3 kıvılcım
uniform vec2 u_scale;
uniform vec2 u_off;
uniform float u_size;
uniform vec4 u_z;         // dönem, kamera çarpanı, kendi akışı (derinlik/sn), sis uzaklığı
uniform vec2 u_span;      // görünür dünya derinliği: başlangıç, bitiş
uniform float u_streak;   // iz boyu (derinlik)
uniform float u_gain;
uniform vec4 u_stops;     // kapıların derinliği
uniform vec4 u_mark;      // dağılma, değmeden beri sn, sıra çarpanı, hepsi yanık (0/1)
uniform float u_door;     // kapı kanadının kayma payı (px)
uniform float u_tee;      // işaretin içindeki T'nin gövdesi ne kadar yanıyor (0-1)
uniform vec4 u_look;      // akan paket gücü, yumuşaklık, biçim (0 daire, 1 kare), toplamsal (0-1)
uniform float u_tint;     // durak ışığı
uniform vec3 u_neutral;
uniform vec3 u_accent;

out vec2 v_local;
flat out vec3 v_box;
flat out vec4 v_color;
flat out float v_alpha;
flat out float v_soft;

const float NEAR = 0.05;

float hash(float n) { return fract(sin(n * 127.1 + 3.7) * 43758.5453); }

vec3 toView(vec2 xy, float depth) {
  vec3 q = vec3(xy - u_cam.xy, depth * u_focal);
  q = vec3(q.x * u_rot.x - q.z * u_rot.y, q.y, q.x * u_rot.y + q.z * u_rot.x);
  return vec3(q.x, q.y * u_rot.z - q.z * u_rot.w, q.y * u_rot.w + q.z * u_rot.z);
}

// Bir kapıya yakınlık (0-1): durakta ışık turuncuya döner.
float nearStop(float z) {
  float best = 0.0;
  for (int i = 0; i < 4; i++) {
    float d = (z - u_stops[i]) / 0.85;
    best = max(best, exp(-d * d));
  }
  return best;
}

void main() {
  vec2 xy = a_p.xy * u_scale + u_off;
  float size = a_q.x * u_size;
  float level = a_q.y;
  float seed = a_q.z;
  float accent = a_r.x;
  float alpha = u_gain;
  float soft = u_look.y;
  float heat = 0.0;
  float trail = u_streak;
  float depth = 1.0;

  if (u_kind == 0) {
    // İşaret: içinden geçilirken her nokta kendi payınca dışa ve derinliğe açılır; düz bir büyüme olmaz.
    float fly = u_mark.x;
    xy = a_p.xy * u_scale * (1.0 + fly * (0.3 + 1.7 * seed)) + u_off;
    depth = fly * (hash(seed * 9.0) - 0.38) * 0.9 - u_cam.z;
    float t = u_mark.y - a_q.w * u_mark.z;
    float on = max(clamp(t / 0.2, 0.0, 1.0), u_mark.w);
    heat = (t > 0.0 ? exp(-t / 0.3) : 0.0) * (1.0 - u_mark.w);
    level = mix(0.1, mix(1.0, 0.16, a_r.y), on);
    accent *= on;
    // T: turuncu çubuğun altındaki gövde (orta sütundaki sönük noktalar). Işık sütunu üstünden geçerken yanar,
    // sütun çekilince söner; böylece A'nın içindeki T küçük ekranda da bir an okunur.
    float stem = a_r.y * (1.0 - step(0.5, abs(a_p.x))) * u_tee;
    level = mix(level, 1.0, stem);
    accent = max(accent, stem);
    size *= 1.0 + 0.22 * heat;
    trail = 0.0;
  } else if (u_kind == 1) {
    float rel = mod(a_p.z - u_cam.z * u_z.y - u_time * u_z.z, u_z.x);
    depth = rel;
    float worldZ = u_cam.z + rel;
    alpha *= smoothstep(u_span.x, u_span.x + 0.8, worldZ) * (1.0 - smoothstep(u_span.y - 1.5, u_span.y, worldZ));
    alpha *= 1.0 - smoothstep(u_z.w * 0.45, u_z.w, depth);
    float prox = nearStop(worldZ) * u_tint;
    accent = max(accent, prox * 0.9);
    if (u_look.x > 0.0) {
      // Duvar: sönük LED'ler ve şeritlerde ileri doğru akan ışık paketleri (her şerit kendi hızında; üçte biri boş).
      float lane = a_q.w;
      float run = fract(worldZ * 0.09 - u_time * (0.035 + 0.06 * lane) + lane * 13.0);
      float pulse = smoothstep(0.86, 0.985, run) * step(0.35, lane) * u_look.x;
      float surface = a_r.y;
      float base = level * (surface < 0.5 ? 0.5 : (surface < 1.5 ? 0.36 : 0.2));
      level = base * (1.0 + 1.6 * prox) + pulse * (0.55 + 0.45 * prox);
      accent = max(accent, pulse * 0.35);
    }
  } else if (u_kind == 2) {
    // Kapı: yaklaşınca iki kanat yana açılır.
    float worldZ = u_stops[int(a_p.z + 0.5)];
    depth = worldZ - u_cam.z;
    float open = 1.0 - smoothstep(0.28, 0.92, depth);
    xy.x += a_r.y * open * u_door;
    alpha *= 1.0 - smoothstep(u_z.w * 0.6, u_z.w, depth);
    // Yaklaşma: 0 uzakta, 1 okuma uzaklığında (cümlenin belirmesiyle aynı aralık).
    float come = 1.0 - smoothstep(1.7, 3.4, depth);
    if (a_q.w >= 0.0) {
      // Glif: uzakta sönük bir LED matrisidir; yaklaşırken satır satır basılır (sitenin termal baskı dili),
      // baskı kafasının az önce geçtiği satır bir an sıcak durur.
      float head = come * 1.12 - a_q.w;
      float printed = step(0.0, head);
      level *= mix(0.16, 1.0, printed);
      accent *= printed;
      heat = printed * exp(-head / 0.07) * (1.0 - smoothstep(0.86, 1.0, come));
    } else {
      // Çerçeve: durağa varınca turuncuya döner.
      accent = come * 0.9;
      level *= 0.5 + 0.5 * come;
    }
    trail *= 0.35;
  } else {
    // Kıvılcım: değme anında işaretten dışa saçılır, yavaşlayarak söner.
    float life = 0.45 + 0.5 * seed;
    float f = u_mark.y / life;
    float eased = 1.0 - (1.0 - clamp(f, 0.0, 1.0)) * (1.0 - clamp(f, 0.0, 1.0));
    xy = u_off + a_p.xy * (a_p.z + a_q.w * eased);
    depth = -u_cam.z;
    alpha *= step(0.0, u_mark.y) * (1.0 - clamp(f, 0.0, 1.0)) * (1.0 - u_mark.w);
    heat = 1.0 - clamp(f * 1.6, 0.0, 1.0);
    trail = 0.0;
  }

  // Yakındaki nokta odak dışına çıkar: yumuşar ve solar, kameraya değmeden söner.
  float close = 1.0 - smoothstep(0.12, 0.55, depth);
  soft = max(soft, close * 0.7);
  alpha *= smoothstep(NEAR, NEAR * 3.5, depth) * mix(1.0, 0.78, close) * pow(clamp(level, 0.0, 1.0), 0.8);

  vec3 q1 = toView(xy, depth);
  if (alpha < 0.003 || q1.z < NEAR * u_focal) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    v_local = vec2(0.0); v_box = vec3(0.0); v_color = vec4(0.0); v_alpha = 0.0; v_soft = 1.0;
    return;
  }
  vec3 q0 = toView(xy, depth + trail);
  if (q0.z < NEAR * u_focal) q0 = q1;
  vec2 s1 = q1.xy * (u_focal / q1.z);
  vec2 s0 = q0.xy * (u_focal / q0.z);

  // Yarım pikselden küçük nokta büyütülür, parlaklığı alanı oranında kısılır (uzakta kırpışmasın).
  float r = size * u_focal / q1.z;
  float rmin = 0.6 / u_px;
  if (r < rmin) { alpha *= (r * r) / (rmin * rmin); r = rmin; }

  vec2 axis = s1 - s0;
  float len = length(axis);
  vec2 dir = len > 0.01 ? axis / len : vec2(1.0, 0.0);
  // İz uzadıkça ışık boyuna yayılır.
  if (len > 0.01) alpha *= sqrt(2.0 * r / (len + 2.0 * r));

  float edge = max(0.75 / u_px, soft * r);
  vec2 box = vec2(len * 0.5 + r, r);
  vec2 local = a_corner * (box + edge + 0.5 / u_px);
  vec2 pos = (s0 + s1) * 0.5 + dir * local.x + vec2(-dir.y, dir.x) * local.y;
  gl_Position = vec4(pos.x * 2.0 / u_view.x, -pos.y * 2.0 / u_view.y, 0.0, 1.0);

  v_local = local;
  v_box = vec3(box, mix(r, r * 0.56, u_look.z));
  vec3 color = mix(u_neutral, u_accent, clamp(accent, 0.0, 1.0));
  color = mix(color, vec3(1.0, 0.96, 0.9), clamp(heat, 0.0, 1.0) * 0.85);
  v_color = vec4(color, 1.0 - u_look.w);
  v_alpha = min(alpha, 1.0);
  v_soft = edge;
}
`;

export const DOT_FS = /* glsl */ `#version 300 es
precision highp float;

in vec2 v_local;
flat in vec3 v_box;
flat in vec4 v_color;
flat in float v_alpha;
flat in float v_soft;
out vec4 o_color;

void main() {
  // Köşesi yuvarlatılmış kutu uzaklığı: yarıçap kutunun yarısıysa kapsül ya da daire olur.
  vec2 d = abs(v_local) - v_box.xy + v_box.z;
  float dist = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - v_box.z;
  float a = (1.0 - smoothstep(-v_soft, v_soft, dist)) * v_alpha;
  o_color = vec4(v_color.rgb * a, a * v_color.a);
}
`;

export const LIGHT_VS = /* glsl */ `#version 300 es
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  gl_Position = vec4(p, 0.0, 1.0);
}
`;

export const LIGHT_FS = /* glsl */ `#version 300 es
precision highp float;

uniform vec2 u_res;      // tuval (px)
uniform float u_px;
uniform int u_pass;      // 0 arka, 1 ön (beyaza açılış)
uniform float u_time;
uniform float u_pitch;   // zemin nokta ızgarasının aralığı (CSS px)
uniform vec4 u_col;      // sütun: x, uç y, tepe y, güç
uniform vec3 u_pool;     // işaretin altındaki parıltı: x, y, güç
uniform vec4 u_ring;     // halka: x, y, yarıçap, güç
uniform vec4 u_vp;       // kaçış noktası: x, y, yarıçap, güç
uniform float u_veil;
uniform float u_warm;
uniform vec4 u_white;    // beyaz: x, y, yarıçap, geçiş genişliği
uniform vec3 u_accent;
uniform vec3 u_cool;
uniform vec3 u_neutral;
uniform vec3 u_mist;
uniform vec3 u_black;
out vec4 o_color;

void main() {
  vec2 c = vec2(gl_FragCoord.x, u_res.y - gl_FragCoord.y) / u_px;

  if (u_pass == 1) {
    float d = distance(c, u_white.xy);
    float w = 1.0 - smoothstep(u_white.z - u_white.w, u_white.z, d);
    // Beyazın kenarında sıcak bir ışık taşması.
    float rim = exp(-max(d - u_white.z + u_white.w * 0.5, 0.0) / (u_white.w * 0.45 + 1.0)) * (1.0 - w);
    vec3 light = mix(u_accent, vec3(1.0), 0.6) * rim * 0.8;
    o_color = vec4(u_mist * w + light, w);
    return;
  }

  // Zemin noktaları: ışık vuran yerde 8 px ızgaranın noktaları yanar (CSS ızgarasıyla aynı hizada).
  vec2 g = (fract(c / u_pitch) - 0.5) * u_pitch;
  float aa = max(0.75 / u_px, 0.4);
  float dots = 1.0 - smoothstep(1.4 - aa, 1.4 + aa, length(g));
  vec3 light = vec3(0.0);

  // Işık sütunu: beyaza yakın ince çekirdek, turuncu gövde, noktalı hale, kenarında serin saçak.
  if (u_col.w > 0.001) {
    float dx = c.x - u_col.x;
    float ax = abs(dx);
    float along = smoothstep(u_col.y + 16.0, u_col.y - 80.0, c.y) * smoothstep(u_col.z - 110.0, u_col.z + 30.0, c.y);
    float tip = exp(-abs(c.y - u_col.y) / 46.0);
    float core = exp(-ax * ax / 7.0);
    float body = exp(-ax * ax / 170.0);
    float halo = exp(-ax / 62.0);
    float fringe = exp(-pow((ax - 150.0 - 22.0 * sign(dx)) / 52.0, 2.0));
    vec3 beam = vec3(1.0, 0.9, 0.78) * core * 0.95
      + u_accent * body * (0.55 + 0.35 * tip)
      + u_accent * halo * (0.07 + 0.62 * dots) * (0.75 + 0.5 * tip)
      + u_cool * fringe * 0.13 * dots;
    light += beam * along * u_col.w;
  }

  // İşaretin altında zemine vuran parıltı.
  if (u_pool.z > 0.001) {
    vec2 pd = (c - u_pool.xy) / vec2(190.0, 26.0);
    float pool = exp(-dot(pd, pd));
    vec2 wd = (c - u_pool.xy) / vec2(330.0, 70.0);
    light += u_accent * (pool * 0.34 + exp(-dot(wd, wd)) * 0.3 * dots) * u_pool.z;
  }

  // Değme anında zemin noktalarına yayılan halka.
  if (u_ring.w > 0.001) {
    float rd = distance(c, u_ring.xy);
    float band = exp(-pow((rd - u_ring.z) / 30.0, 2.0));
    // İlk ekranda halka yalnız zemin noktalarını yakar. Koridorda (perde inmişken) kapı geçişinin halkasıdır:
    // noktalara bağlı kalmadan ince bir ışık çemberi olarak yayılır, ardında sönük bir iz bırakır.
    float open = smoothstep(0.5, 0.9, u_veil);
    float trail = exp(-max(u_ring.z - rd, 0.0) / 120.0) * step(rd, u_ring.z) * 0.22;
    float body = mix(dots, 0.3 + 0.7 * dots + trail, open);
    light += mix(u_accent, vec3(1.0, 0.92, 0.84), 0.35) * (band * body + trail * open * 0.4) * u_ring.w;
  }

  // Kaçış noktası: nefes alan parıltı; durakta turuncu, arada nötr.
  if (u_vp.w > 0.001) {
    float vd = distance(c, u_vp.xy);
    float breath = 0.86 + 0.14 * sin(u_time * 1.3);
    vec3 tone = mix(u_neutral, u_accent, u_warm);
    light += tone * (exp(-vd / u_vp.z) * 0.8 + exp(-vd / (u_vp.z * 0.28)) * 0.6) * u_vp.w * breath;
  }

  // Perde: koridorda CSS zeminini derin siyaha çeker, kenarlarda biraz daha koyu.
  vec2 e = (c * u_px / u_res - 0.5) * 2.0;
  float veil = u_veil * (0.82 + 0.18 * smoothstep(0.4, 1.3, length(e)));
  o_color = vec4(u_black * veil + light, veil);
}
`;
