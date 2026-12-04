import{b as Ht,a as $t}from"./mark.BtNVIhNQ.js";import{S as jt}from"./effects.sK8lvr6V.js";import{glyph as Qt}from"./glyphs.Cb0KcKd9.js";import"./font.DiGWmdGk.js";import"./index.CrjRtm3M.js";const Te=[{scale:1,detail:1},{scale:.75,detail:1},{scale:.6,detail:.5},{scale:.45,detail:.25},{scale:.34,detail:0}],At=24,Jt=34,ea=125,ta=2,He=10,aa=500,St="nextgen:acilis-basamak";function na(t,o,a){let e=t;try{e=Math.max(e,Math.min(Te.length-1,Number(sessionStorage.getItem(St))||0))}catch{}let i=[],d=He,n=0;return{get tier(){return e},rest(){i=[],d=He},sample(f){if(f>aa){i=[];return}if(d>0){d--;return}if(i.push(f),i.length<At)return;const b=i.sort((g,y)=>g-y)[At>>1];if(i=[],b>Jt&&e<Te.length-1){e++,d=He,n=0;try{sessionStorage.setItem(St,String(e))}catch{}o(e)}else b>ea?++n>=ta&&a():n=0}}}const oa=`#version 300 es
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
`,ra=`#version 300 es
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
`,ia=`#version 300 es
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  gl_Position = vec4(p, 0.0, 1.0);
}
`,la=`#version 300 es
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
`,zt=9;function me(t){let o=t>>>0;return()=>{o=o+1831565813>>>0;let a=o;return a=Math.imul(a^a>>>15,a|1),a^=a+Math.imul(a^a>>>7,a|61),((a^a>>>14)>>>0)/4294967296}}class de{out=[];add(o,a,e,i,d,n,f,b=0,g=0){this.out.push(o,a,e,i,d,n,f,b,g)}done(){return new Float32Array(this.out)}}function sa(){const t=new de,o=me(11);for(const a of Ht)t.add(a.x-18,a.y-18,0,$t*a.scale,1,o(),a.order,a.accent?1:0,a.dim?1:0);return t.done()}const S={halfX:.42,maxX:560,halfY:.36,maxY:340,corner:30,pitch:11,dot:2.2,inset:11,glyphY:-.16,cell:1/185,cellMin:3,cellMax:5.5,fill:.7};function Mt(t,o,a,e){const i=Math.min(a,t,o),d=2*(t-i),n=2*(o-i),f=Math.PI/2*i,b=2*d+2*n+4*f,g=Math.max(8,Math.round(b/e)),y=[{length:d/2,at:l=>[l*(t-i),-o]},{length:f,at:l=>[t-i+Math.sin(l*Math.PI/2)*i,-o+i-Math.cos(l*Math.PI/2)*i]},{length:n,at:l=>[t,-o+i+l*n]},{length:f,at:l=>[t-i+Math.cos(l*Math.PI/2)*i,o-i+Math.sin(l*Math.PI/2)*i]},{length:d,at:l=>[t-i-l*d,o]},{length:f,at:l=>[-t+i-Math.sin(l*Math.PI/2)*i,o-i+Math.cos(l*Math.PI/2)*i]},{length:n,at:l=>[-t,o-i-l*n]},{length:f,at:l=>[-t+i-Math.cos(l*Math.PI/2)*i,-o+i-Math.sin(l*Math.PI/2)*i]},{length:d/2,at:l=>[-t+i+l*(t-i),-o]}],v=[],p=b/g;let s=0,c=p/2;for(const l of y){for(;c<s+l.length;)v.push(l.at((c-s)/(l.length||1))),c+=p;s+=l.length}return v}function ca(t,o){return{halfX:Math.min(t*S.halfX,S.maxX),halfY:Math.min(o*S.halfY,S.maxY),glyphY:o*S.glyphY,cell:Math.min(S.cellMax,Math.max(S.cellMin,o*S.cell))}}function ua(t,o,a,e){const i=new de,d=me(47),n=ca(a,e),f=Mt(n.halfX,n.halfY,S.corner,S.pitch),b=Mt(n.halfX-S.inset,n.halfY-S.inset,S.corner-S.inset*.6,S.pitch);return t.forEach((g,y)=>{if(f.forEach(([p,s],c)=>i.add(p,s,y,S.dot,.9,d(),-1,0,p===0?c%2?1:-1:Math.sign(p))),b.forEach(([p,s],c)=>i.add(p,s,y,S.dot*.8,.26,d(),-1,0,p===0?c%2?1:-1:Math.sign(p))),!g)return;const v=(o-1)/2;for(let p=0;p<o;p++)for(let s=0;s<o;s++){const c=g[p*o+s];c<=0||i.add((s-v)*n.cell,n.glyphY+(p-v)*n.cell,y,n.cell*S.fill/2,Math.min(1,c),d(),p/(o-1),1,s<o/2?-1:1)}}),i.done()}const ue={half:1.06,rows:17,cols:29,ring:.16,rings:60,dot:3.1},Et=ue.ring*ue.rings;function fa(t=1){const o=new de,a=me(23),{rows:e,cols:i,ring:d,rings:n,dot:f}=ue,b=Array.from({length:e*2},()=>a()),g=Array.from({length:i*2},()=>a());for(let y=0;y<n;y+=t){const v=y*d;for(let p=0;p<e;p++){const s=-1+2*p/(e-1);o.add(-1,s,v,f,.5+.5*a(),a(),b[p],0,0),o.add(1,s,v,f,.5+.5*a(),a(),b[e+p],0,0)}for(let p=1;p<i-1;p++){const s=-1+2*p/(i-1);o.add(s,1,v,f,.5+.5*a(),a(),g[p],0,1),o.add(s,-1,v,f,.5+.5*a(),a(),g[i+p],0,2)}}return o.done()}const G={count:1400,period:14,inner:1.3,outer:5.2},Re={count:220,period:6};function ma(){const t=new de,o=me(71);let a=0;for(;a<G.count;){const e=(o()*2-1)*G.outer,i=(o()*2-1)*G.outer;Math.max(Math.abs(e),Math.abs(i))<G.inner||(t.add(e,i,o()*G.period,1.8+2.4*o(),.25+.5*o(),o(),0),a++)}return t.done()}function da(){const t=new de,o=me(89);for(let a=0;a<Re.count;a++)t.add((o()*2-1)*.92,(o()*2-1)*.92,o()*Re.period,1.1+2.2*o(),.2+.4*o(),o(),0);return t.done()}function Tt(t,o,a){const e=t.createProgram();for(const[i,d]of[[t.VERTEX_SHADER,o],[t.FRAGMENT_SHADER,a]]){const n=t.createShader(i);if(t.shaderSource(n,d),t.compileShader(n),!t.getShaderParameter(n,t.COMPILE_STATUS))throw new Error(t.getShaderInfoLog(n)??"shader");t.attachShader(e,n),t.deleteShader(n)}if(t.linkProgram(e),!t.getProgramParameter(e,t.LINK_STATUS))throw new Error(t.getProgramInfoLog(e)??"link");return e}function Rt(t,o,a){return Object.fromEntries(a.map(e=>[e,t.getUniformLocation(o,`u_${e}`)]))}const pa=14,Lt=.4,qt=1.5,ha=["view","focal","cam","rot","time","px","kind","scale","off","size","z","span","streak","gain","stops","mark","tee","door","look","tint","neutral","accent"],va=["res","px","pass","time","pitch","col","pool","ring","vp","veil","warm","white","accent","cool","neutral","mist","black"];function _a(t,o,a){const e=t.getContext("webgl2",{alpha:!0,antialias:!1,depth:!1,stencil:!1,premultipliedAlpha:!0,powerPreference:"high-performance"});if(!e)return null;let i,d;try{i=Tt(e,oa,ra),d=Tt(e,ia,la)}catch{return null}const n=Rt(e,i,ha),f=Rt(e,d,va),b=e.getExtension("WEBGL_debug_renderer_info"),g=String(b?e.getParameter(b.UNMASKED_RENDERER_WEBGL):e.getParameter(e.RENDERER)),y=/swiftshader|llvmpipe|software|basic render/i.test(g),v=e.createBuffer();e.bindBuffer(e.ARRAY_BUFFER,v),e.bufferData(e.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),e.STATIC_DRAW);const p=new Map,s=zt*4;let c=1,l=1,w=1;e.disable(e.DEPTH_TEST),e.enable(e.BLEND),e.blendFunc(e.ONE,e.ONE_MINUS_SRC_ALPHA),e.clearColor(0,0,0,0);const Y=(r,x=1)=>{const h=p.get(r),z=h?Math.floor(h.count*x):0;!h||z<1||(e.bindVertexArray(h.vao),e.drawArraysInstanced(e.TRIANGLE_STRIP,0,4,z))};return{software:y,resize(r,x,h){c=Math.max(1,r),l=Math.max(1,x),w=h;const z=Math.max(1,Math.round(c*h)),F=Math.max(1,Math.round(l*h));(t.width!==z||t.height!==F)&&(t.width=z,t.height=F)},layer(r,x){let h=p.get(r);if(!h){const z=e.createVertexArray(),F=e.createBuffer();e.bindVertexArray(z),e.bindBuffer(e.ARRAY_BUFFER,v),e.enableVertexAttribArray(0),e.vertexAttribPointer(0,2,e.FLOAT,!1,0,0),e.bindBuffer(e.ARRAY_BUFFER,F),[[1,3,0],[2,4,12],[3,2,28]].forEach(([D,T,ne])=>{e.enableVertexAttribArray(D),e.vertexAttribPointer(D,T,e.FLOAT,!1,s,ne),e.vertexAttribDivisor(D,1)}),e.bindVertexArray(null),h={vao:z,buffer:F,count:0},p.set(r,h)}e.bindBuffer(e.ARRAY_BUFFER,h.buffer),e.bufferData(e.ARRAY_BUFFER,x,e.STATIC_DRAW),h.count=x.length/zt},draw(r){e.viewport(0,0,t.width,t.height),e.clear(e.COLOR_BUFFER_BIT),e.useProgram(d),e.bindVertexArray(null),e.uniform2f(f.res,t.width,t.height),e.uniform1f(f.px,w),e.uniform1f(f.time,r.time),e.uniform1f(f.pitch,a),e.uniform3fv(f.accent,o.accent),e.uniform3fv(f.cool,o.cool),e.uniform3fv(f.neutral,o.neutral),e.uniform3fv(f.mist,o.mist),e.uniform3fv(f.black,o.black);const x=c/2,h=l/2;e.uniform4f(f.col,x+r.column[0],h+r.column[1],h+r.column[2],r.column[3]),e.uniform3f(f.pool,x+r.pool[0],h+r.pool[1],r.pool[2]),e.uniform4f(f.ring,x+r.ring[0],h+r.ring[1],r.ring[2],r.ring[3]),e.uniform4f(f.vp,x+r.vp[0],h+r.vp[1],r.vp[2],r.vp[3]),e.uniform1f(f.veil,r.veil),e.uniform1f(f.warm,r.warm),e.uniform1i(f.pass,0),e.drawArrays(e.TRIANGLES,0,3),e.useProgram(i),e.uniform2f(n.view,c,l),e.uniform1f(n.focal,r.focal),e.uniform3f(n.cam,r.camX,r.camY,r.camZ),e.uniform4f(n.rot,Math.cos(r.yaw),Math.sin(r.yaw),Math.cos(r.pitch),Math.sin(r.pitch)),e.uniform1f(n.time,r.time),e.uniform1f(n.px,w),e.uniform4fv(n.stops,r.stops),e.uniform4f(n.mark,r.fly,r.sinceTouch,r.orderSpan,r.lit?1:0),e.uniform1f(n.tee,r.tee),e.uniform3fv(n.neutral,o.neutral),e.uniform3fv(n.accent,o.accent),e.uniform1f(n.door,r.door),r.corridor>.002&&(e.uniform1i(n.kind,1),e.uniform2f(n.scale,r.halfX,r.halfY),e.uniform2f(n.off,0,0),e.uniform1f(n.size,1),r.detail>0&&(e.uniform2f(n.span,-1e6,1e6),e.uniform4f(n.z,G.period,Lt,.012,G.period*.9),e.uniform1f(n.streak,r.streak*Lt),e.uniform1f(n.gain,r.corridor*.7),e.uniform4f(n.look,0,.3,0,1),e.uniform1f(n.tint,.5),Y("far",r.detail)),e.uniform2f(n.span,r.from,r.to),e.uniform4f(n.z,Et,1,0,Et*.92),e.uniform1f(n.streak,r.streak),e.uniform1f(n.gain,r.corridor),e.uniform4f(n.look,1,0,1,.35),e.uniform1f(n.tint,1),Y("walls"),e.uniform1i(n.kind,2),e.uniform2f(n.scale,1,1),e.uniform4f(n.z,1,1,0,pa),e.uniform4f(n.look,0,0,1,.2),Y("gates"),r.detail>0&&(e.uniform1i(n.kind,1),e.uniform2f(n.scale,r.halfX,r.halfY),e.uniform2f(n.span,-1e6,1e6),e.uniform4f(n.z,Re.period,qt,.05,Re.period*.85),e.uniform1f(n.streak,r.streak*qt),e.uniform1f(n.gain,r.corridor*.6),e.uniform4f(n.look,0,.5,0,1),e.uniform1f(n.tint,.5),Y("dust",r.detail))),r.camZ<1.2&&(e.uniform1i(n.kind,0),e.uniform2f(n.scale,r.markUnit,r.markUnit),e.uniform2f(n.off,r.markX,r.markY),e.uniform1f(n.size,r.markUnit),e.uniform4f(n.z,1,1,0,1e6),e.uniform1f(n.streak,0),e.uniform1f(n.gain,1),e.uniform4f(n.look,0,0,0,0),e.uniform1f(n.tint,0),Y("mark")),r.white[2]>.5&&(e.useProgram(d),e.bindVertexArray(null),e.uniform4f(f.white,x+r.white[0],h+r.white[1],r.white[2],r.white[3]),e.uniform1i(f.pass,1),e.drawArrays(e.TRIANGLES,0,3))},destroy(){for(const r of p.values())e.deleteBuffer(r.buffer),e.deleteVertexArray(r.vao);p.clear(),e.deleteBuffer(v),e.deleteProgram(i),e.deleteProgram(d)}}}const $e="nextgen:ses",ya=.5,It=[392,440,523.25,587.33],ka=()=>{try{return localStorage.getItem($e)==="1"}catch{return!1}},ga=t=>{try{t?localStorage.setItem($e,"1"):localStorage.removeItem($e)}catch{}};function xa(){const t=window.AudioContext??window.webkitAudioContext;if(!t)return null;let o=ka(),a=null,e=null,i=null,d=null,n=null;const f=()=>{if(a){a.state==="suspended"&&a.resume();return}a=new t,e=a.createGain(),e.gain.value=ya,e.connect(a.destination),i=a.createBuffer(1,a.sampleRate*2,a.sampleRate);const s=i.getChannelData(0);for(let l=0;l<s.length;l++)s[l]=Math.random()*2-1;const c=a.createBufferSource();c.buffer=i,c.loop=!0,n=a.createBiquadFilter(),n.type="bandpass",n.frequency.value=320,n.Q.value=.7,d=a.createGain(),d.gain.value=0,c.connect(n).connect(d).connect(e),c.start()},b=()=>{a&&(d?.gain.setTargetAtTime(0,a.currentTime,.05),a.suspend())},g=()=>{o&&f(),removeEventListener("pointerdown",g),removeEventListener("keydown",g)};o&&(addEventListener("pointerdown",g),addEventListener("keydown",g));const y=()=>o&&a!==null&&a.state==="running",v=(s,c,l,w,Y,r,x=1)=>{if(!a||!e||!i)return;const h=a.createBufferSource();h.buffer=i;const z=a.createBiquadFilter();z.type=w,z.Q.value=x,z.frequency.setValueAtTime(Y,s),z.frequency.exponentialRampToValueAtTime(r,s+c);const F=a.createGain();F.gain.setValueAtTime(1e-4,s),F.gain.exponentialRampToValueAtTime(l,s+Math.min(.08,c*.3)),F.gain.exponentialRampToValueAtTime(1e-4,s+c),h.connect(z).connect(F).connect(e),h.start(s,Math.random()*1.2,c+.05)},p=(s,c,l,w,Y="sine",r)=>{if(!a||!e)return;const x=a.createOscillator();x.type=Y,x.frequency.setValueAtTime(c,s),r&&x.frequency.exponentialRampToValueAtTime(r,s+l);const h=a.createGain();h.gain.setValueAtTime(1e-4,s),h.gain.exponentialRampToValueAtTime(w,s+.012),h.gain.exponentialRampToValueAtTime(1e-4,s+l),x.connect(h).connect(e),x.start(s),x.stop(s+l+.05)};return{get on(){return o},toggle(){return o=!o,ga(o),o?(f(),a&&p(a.currentTime+.02,880,.09,.05,"triangle")):b(),o},wind(s){if(!y()||!a||!d||!n)return;const c=a.currentTime;d.gain.setTargetAtTime(s*.11,c,.12),n.frequency.setTargetAtTime(280+s*900,c,.18)},pass(s){if(!y()||!a)return;const c=a.currentTime;s?v(c,.55,.2,"bandpass",380,2600,1.4):v(c,.55,.16,"bandpass",2200,340,1.4),p(c,96,.3,.2,"sine",44)},arrive(s){if(!y()||!a)return;const c=a.currentTime;for(let w=0;w<5;w++)v(c+w*.042,.022,.07,"highpass",3200,5200,.6);const l=It[s%It.length];p(c+.24,l,.5,.055,"triangle"),p(c+.34,l*1.5,.6,.04,"triangle")},open(){if(!y()||!a)return;const s=a.currentTime;v(s,1.5,.14,"lowpass",300,7e3,.5);for(const[c,l]of[261.63,392,523.25].entries())p(s+.15+c*.09,l,1.4,.035,"sine")},tick(){!y()||!a||v(a.currentTime,.02,.06,"highpass",2600,4200,.6)},close(){removeEventListener("pointerdown",g),removeEventListener("keydown",g),a&&a.close(),a=null}}}const te=4,ae=1,fe={first:1.05,step:.75,exit:.7},je=t=>te*(t+1),ee=t=>fe.first+t*fe.step,Nt=t=>ee(Math.max(0,t-1))+fe.exit,M=(t,o=0,a=1)=>t<o?o:t>a?a:t,X=(t,o,a)=>t+(o-t)*a,A=(t,o,a)=>{const e=M((a-t)/(o-t||1e-6));return e*e*(3-2*e)},wa=t=>t*t*t*(t*(6*t-15)+10),ba=.14,Pt=t=>X(wa(t),t,ba);function Aa(t,o){let a=0,e=-ae;for(let d=0;d<o;d++){const n=ee(d),f=je(d)-ae;if(t<=n)return X(e,f,Pt(M((t-a)/(n-a))));a=n,e=f}const i=Nt(o);return t<=i?X(e,e+te,Pt(M((t-a)/(i-a||1)))):e+te+(t-i)*.4}function Sa(t){if(t<=.4||t>=3.5)return{scale:1,opacity:0,blur:0};const o=A(3.4,1.7,t)*A(.42,.78,t),a=9*A(1.3,3.2,t)+4*A(.8,.45,t);return{scale:ae/t,opacity:o,blur:a}}const _={drop:.12,touch:.78,land:.98,span:1.25,retract:1.7,done:2.7,ring:.95},za=2,Ma=.9,Ea=.09,Ta=.165,ze={perSpeed:.032,max:.3,settle:.14},J={yaw:2.4,pitch:1.6,shift:14,follow:.22,rest:.4},Me={x:.5,y:.4,wx:.31,wy:.23},Ft=18,Dt=Math.PI/180,ce={lead:.15,time:1.1,gain:.7,flash:1.4,streak:.16},Ra=6,Ot={gain:.5,breath:.9},La=.42;let Yt=null;const qa=(t,o)=>{const a=/^#?([0-9a-f]{6})/i.exec(t.trim());if(!a)return o;const e=parseInt(a[1],16);return[(e>>16)/255,(e>>8&255)/255,(e&255)/255]};function Ia(t){const o=getComputedStyle(t),a=(e,i)=>qa(o.getPropertyValue(e),i);return{palette:{neutral:a("--color-paper",[.93,.94,.93]),accent:a("--color-orange",[1,.35,.12]),cool:a("--color-cyan",[.18,.84,1]),mist:a("--color-mist",[.98,.98,.97]),black:a("--color-black",[.02,.02,.03])},pitch:parseFloat(o.getPropertyValue("--dot-pitch"))||8}}let Ee=null;function Pa({root:t,stage:o,canvas:a,onStuck:e}){const{palette:i,pitch:d}=Ia(o);if(Ee??=_a(a,i,d),!Ee)return null;const n=Ee,f=t.querySelector("[data-opening-sign] svg"),b=t.querySelector("[data-opening-intro]"),g=t.querySelector("[data-opening-paper]"),y=[...t.querySelectorAll("[data-opening-stop]")],v=t.querySelector("[data-opening-rail]"),p=v?[...v.querySelectorAll("[data-opening-rail-stop]")]:[],s=v?[...v.querySelectorAll("[data-opening-rail-link]")]:[],c=t.querySelector("[data-opening-sound]");Yt??=xa();const l=Yt;c&&(c.hidden=!l,c.setAttribute("aria-pressed",String(l?.on??!1)));const w=Math.min(y.length,4),r=(Number(t.dataset.screens)||6)-1,x=Nt(w),h=[1e6,1e6,1e6,1e6];for(let u=0;u<w;u++)h[u]=je(u);const z=w?je(w-1):0,F=y.slice(0,w).map(u=>u.dataset.glyph?Qt(u.dataset.glyph).rest():null);n.layer("mark",sa()),n.layer("walls",fa()),n.layer("far",ma()),n.layer("dust",da());let D=1,T=1,ne=0,Qe=0,Je=0,Le=1;const pe=na(n.software?2:0,()=>qe(),()=>e());function qe(){const u=o.getBoundingClientRect();if((u.width!==D||u.height!==T)&&n.layer("gates",ua(F,jt,u.width,u.height)),D=u.width,T=u.height,ne=t.getBoundingClientRect().top+scrollY,f){const L=f.getBoundingClientRect();Qe=L.left+L.width/2-(u.left+D/2),Je=L.top+L.height/2-(u.top+T/2),Le=L.width/36}n.resize(D,T,Math.min(devicePixelRatio||1,za)*Te[pe.tier].scale)}qe();const et=new ResizeObserver(qe);et.observe(o);const tt=()=>M((scrollY-ne)/T,0,r);let R=tt();const at=R>.15;let nt=0,Ie=performance.now(),Z=0,K=!1,ot=!0,Pe=!0,Fe=Number.NaN,he=0;const rt=matchMedia("(hover: none)").matches;let oe=0,re=0,ve=0,_e=0,ye=null,it=-1,De=-1;const Oe=y.map(()=>!1);let lt=!1,Ye=-1;const st=s.map(()=>-1);let ie=-1,ct=-10,ke=1,Ce=!1,Ne=!1;const m={time:0,focal:1,camX:0,camY:0,camZ:-ae,yaw:0,pitch:0,streak:0,markX:0,markY:0,markUnit:1,tee:0,fly:0,sinceTouch:0,orderSpan:_.span,lit:at,corridor:0,halfX:1,halfY:1,from:.5,to:z+te,stops:h,door:0,detail:1,column:[0,0,0,0],pool:[0,0,0],ring:[0,0,0,0],vp:[0,0,1,0],veil:0,warm:0,white:[0,0,0,1]},Be=(u,L,O)=>{const C=m.focal,W=u-m.camX,E=L-m.camY,xe=O*C,le=Math.cos(m.yaw),V=Math.sin(m.yaw),H=Math.cos(m.pitch),$=Math.sin(m.pitch),we=W*le-xe*V,U=W*V+xe*le,be=E*H-U*$,Ve=E*$+U*H,j=C/Math.max(Ve,1);return[we*j,be*j,j]};function Bt(u){const L=u-Ie;Ie=u,pe.sample(L);const O=Math.min(Math.max(L,0)/1e3,.1);nt+=O;const C=nt,W=tt();R+=(W-R)*(1-Math.exp(-O/Ea)),Math.abs(W-R)<5e-4&&(R=W);const E=Aa(R,w);m.time=C,m.focal=Ma*T,m.camZ=E;const xe=Number.isNaN(Fe)||O<=0?0:(E-Fe)/O;Fe=E,he+=(xe-he)*(1-Math.exp(-O/ze.settle)),m.streak=M(he*ze.perSpeed,-.3,ze.max),m.detail=Te[pe.tier].detail,m.halfX=D/2*ue.half,m.halfY=T/2*ue.half,m.door=D*S.halfX,m.corridor=A(-.7,.4,E),rt&&!ye&&(oe=Math.sin(C*Me.wx)*Me.x,re=Math.sin(C*Me.wy+1.3)*Me.y);const le=1-Math.exp(-O/J.follow);ve+=(oe-ve)*le,_e+=(re-_e)*le;const V=X(J.rest,1,m.corridor);m.yaw=ve*J.yaw*Dt*V,m.pitch=_e*J.pitch*Dt*V,m.camX=ve*J.shift*V,m.camY=_e*J.shift*.6*V;const[H,$]=Be(0,0,1e5),we=1-A(-ae,-.25,E);m.markX=Qe*we,m.markY=Je*we,m.markUnit=Le,m.fly=A(-.55,.2,E);const[U,be,Ve]=Be(m.markX,m.markY,Math.max(.2,-E)),j=Le*Ve,q=at?_.done+1:C,Ae=1-A(.02,.3,R),Ue=-T/2-120,Se=be+1.8*j,Ge=be+18*j,Vt=M((q-_.drop)/(_.touch-_.drop)),Ut=M((q-_.touch)/(_.land-_.touch)),Gt=q<_.touch?X(Ue,Se,Vt**2.2):X(Se,Ge+10,Ut),Xt=X(Ue-200,Ge+60,A(_.retract,_.done,q)),_t=A(_.drop,_.drop+.2,q)*(1-A(_.retract+.35,_.done,q))*Ae,Zt=.86+.14*Math.sin(C*Ot.breath),yt=A(_.done-.5,_.done+.7,q)*Ot.gain*Zt*Ae;m.column=yt>_t?[U,Se,Ue-200,yt]:[U,Gt,Xt,_t],m.tee=A(_.touch,_.land+.2,q)*(1-A(_.retract,_.done,q)),m.pool=[U,Ge+22,A(_.touch,_.done,q)*Ae],m.sinceTouch=q-_.touch;const kt=M((q-_.touch)/_.ring);m.ring=[U,Se,24+620*(1-(1-kt)**2),q>_.touch?(1-kt)**1.6*.9*Ae:0],m.veil=A(-.85,.3,E)*.92;let Xe=0;for(let k=0;k<w;k++)Xe=Math.max(Xe,Math.exp(-(((E+ae-h[k])/.85)**2)));m.warm=Xe;const gt=A(z+te-5,z+te-1.2,E);m.vp=[H,$,(70+260*gt)*(T/900),m.corridor*(.3+.9*gt)];const I=A(x-La,x,R),Ze=Math.hypot(D,T)*.62;m.white=[H,$,I>0?I**1.6*Ze*1.9:0,40+I*Ze*.7];let Q=0;for(let k=0;k<w;k++)E>h[k]-ce.lead&&Q++;ie>=0&&Q!==ie&&(ct=C,ke=Q>ie?1:-1,l?.pass(ke>0)),Q!==ie&&(t.dataset.gate=String(Q)),ie=Q;const xt=M((C-ct)/ce.time);if(xt<1&&m.ring[3]<=.001){const k=1-xt,P=1-k**1.7,N=ke>0?P:1-P;m.ring=[H,$,m.door*.25+N*Ze,k**1.5*ce.gain*(1-I)],m.vp=[m.vp[0],m.vp[1],m.vp[2],m.vp[3]*(1+ce.flash*k**2)],m.streak=M(m.streak+ke*ce.streak*k**2,-.3,ze.max)}l?.wind(M(Math.abs(he)/Ra)*m.corridor*(1-I)),I>.05!==Ce&&(Ce=I>.05,Ce&&R<x&&l?.open()),(I<1||De<1)&&n.draw(m);const Ke=A(0,.24,R);b&&Ke!==it&&(it=Ke,b.style.setProperty("--exit",Ke.toFixed(3)));for(let k=0;k<y.length;k++){const P=y[k],N=(k<w?h[k]:1e6)-E,B=Sa(N);if(B.opacity<.004){Oe[k]&&(Oe[k]=!1,P.style.opacity="0");continue}Oe[k]=!0;const[se,Kt,Wt]=Be(0,Ta*T,N);P.style.transform=`translate(-50%, -50%) translate(${se.toFixed(1)}px, ${Kt.toFixed(1)}px) scale(${Wt.toFixed(4)})`,P.style.opacity=B.opacity.toFixed(3);const bt=Math.round(B.blur*2)/2;P.style.filter=bt>0?`blur(${bt}px)`:""}if(v){const k=R>ee(0)-.55&&I<.2;k!==lt&&(lt=k,v.toggleAttribute("data-on",k));const P=M(Math.round((R-ee(0))/fe.step),0,w-1);P!==Ye&&(Ye>=0&&k&&l?.arrive(P),Ye=P,p.forEach((N,B)=>{B===P?N.setAttribute("aria-current","step"):N.removeAttribute("aria-current"),N.toggleAttribute("data-passed",B<P)})),s.forEach((N,B)=>{const se=Math.round(M((R-ee(B))/fe.step)*50)/50;se!==st[B]&&(st[B]=se,N.style.setProperty("--fill",String(se)))})}c&&I<.2!==Ne&&(Ne=I<.2,c.toggleAttribute("data-on",Ne));const wt=I>=.5;wt===Pe&&(Pe=!wt,o.classList.toggle("theme-dark",Pe));const We=A(.8,1,I);g&&We!==De&&(De=We,g.style.opacity=We.toFixed(3))}const ut=u=>{Z=0,K&&(Bt(u),Z=requestAnimationFrame(ut))},ge=()=>{const u=ot&&!document.hidden;u&&!K?(K=!0,Ie=performance.now(),pe.rest(),Z=requestAnimationFrame(ut)):!u&&K&&(K=!1,cancelAnimationFrame(Z),Z=0,l?.wind(0))},ft=new IntersectionObserver(u=>{ot=u[u.length-1].isIntersecting,ge()});ft.observe(t),document.addEventListener("visibilitychange",ge);const mt=u=>{u.pointerType==="mouse"&&(oe=M(u.clientX/innerWidth*2-1,-1,1),re=M(u.clientY/innerHeight*2-1,-1,1))},dt=()=>{oe=re=0},pt=u=>{u.gamma==null||u.beta==null||(ye??={gamma:u.gamma,beta:u.beta},oe=M((u.gamma-ye.gamma)/Ft,-1,1),re=M((u.beta-ye.beta)/Ft,-1,1))};rt?addEventListener("deviceorientation",pt):(addEventListener("pointermove",mt,{passive:!0}),document.documentElement.addEventListener("pointerleave",dt));const ht=u=>{const L=u.target.closest("[data-opening-rail-stop]"),O=L?p.indexOf(L):-1;O<0||(l?.tick(),scrollTo({top:Math.round(ne+ee(O)*T),behavior:"smooth"}))};v?.addEventListener("click",ht);const vt=()=>{l&&c&&c.setAttribute("aria-pressed",String(l.toggle()))};return c?.addEventListener("click",vt),ge(),{stop(){K=!1,cancelAnimationFrame(Z),ft.disconnect(),et.disconnect(),document.removeEventListener("visibilitychange",ge),removeEventListener("deviceorientation",pt),removeEventListener("pointermove",mt),document.documentElement.removeEventListener("pointerleave",dt),b?.style.removeProperty("--exit");for(const u of y)u.style.transform=u.style.opacity=u.style.filter="";g&&(g.style.opacity=""),v?.removeEventListener("click",ht),c?.removeEventListener("click",vt),c?.removeAttribute("data-on"),l?.wind(0),v?.removeAttribute("data-on"),delete t.dataset.gate;for(const u of p)u.removeAttribute("aria-current"),u.removeAttribute("data-passed");for(const u of s)u.style.removeProperty("--fill");o.classList.add("theme-dark")}}}function Fa(){Ee=null}const Da="(prefers-reduced-motion: reduce)",Ct=document.querySelector("[data-opening]");Ct&&Oa(Ct);function Oa(t){const o=t.querySelector("[data-opening-stage]"),a=t.querySelector("[data-opening-canvas]");if(!o||!a){t.dataset.mode="static";return}const e=matchMedia(Da);let i=null,d=!1;const n=()=>{const f=!e.matches&&!d&&"IntersectionObserver"in window&&"ResizeObserver"in window;f&&!i?(i=Pa({root:t,stage:o,canvas:a,onStuck:()=>{d=!0,n()}}),i||(d=!0)):!f&&i&&(i.stop(),i=null),t.dataset.mode=i?"live":"static"};a.addEventListener("webglcontextlost",f=>{f.preventDefault(),Fa(),d=!0,n()}),a.addEventListener("webglcontextrestored",()=>{d=!1,n()}),e.addEventListener("change",n),n()}
