import{a as e,r as t}from"./mark.DsucUH-s.js";import{t as n}from"./glyphs.Aduy62rc.js";var r=[{scale:1,detail:1},{scale:.75,detail:1},{scale:.6,detail:.5},{scale:.45,detail:.25},{scale:.34,detail:0}],i=24,a=34,o=125,s=2,c=10,l=500,u=`nextgen:acilis-basamak`;function d(e,t,n){let d=e;try{d=Math.max(d,Math.min(r.length-1,Number(sessionStorage.getItem(u))||0))}catch{}let f=[],p=c,m=0;return{get tier(){return d},rest(){f=[],p=c},sample(e){if(e>l){f=[];return}if(p>0){p--;return}if(f.push(e),f.length<i)return;let h=f.sort((e,t)=>e-t)[12];if(f=[],h>a&&d<r.length-1){d++,p=c,m=0;try{sessionStorage.setItem(u,String(d))}catch{}t(d)}else h>o?++m>=s&&n():m=0}}}var f=`#version 300 es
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
`,p=`#version 300 es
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
`,m=`#version 300 es
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  gl_Position = vec4(p, 0.0, 1.0);
}
`,h=`#version 300 es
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
`;function g(e){let t=e>>>0;return()=>{t=t+0x6d2b79f5>>>0;let e=t;return e=Math.imul(e^e>>>15,e|1),e^=e+Math.imul(e^e>>>7,e|61),((e^e>>>14)>>>0)/4294967296}}var _=class{out=[];add(e,t,n,r,i,a,o,s=0,c=0){this.out.push(e,t,n,r,i,a,o,s,c)}done(){return new Float32Array(this.out)}};function v(){let n=new _,r=g(11);for(let i of t)n.add(i.x-18,i.y-18,0,e*i.scale,1,r(),i.order,+!!i.accent,+!!i.dim);return n.done()}var y={halfX:.42,maxX:560,halfY:.36,maxY:340,corner:30,pitch:11,dot:2.2,inset:11,glyphY:-.16,cell:1/185,cellMin:3,cellMax:5.5,fill:.7};function b(e,t,n,r){let i=Math.min(n,e,t),a=2*(e-i),o=2*(t-i),s=Math.PI/2*i,c=2*a+2*o+4*s,l=Math.max(8,Math.round(c/r)),u=[{length:a/2,at:n=>[n*(e-i),-t]},{length:s,at:n=>[e-i+Math.sin(n*Math.PI/2)*i,-t+i-Math.cos(n*Math.PI/2)*i]},{length:o,at:n=>[e,-t+i+n*o]},{length:s,at:n=>[e-i+Math.cos(n*Math.PI/2)*i,t-i+Math.sin(n*Math.PI/2)*i]},{length:a,at:n=>[e-i-n*a,t]},{length:s,at:n=>[-e+i-Math.sin(n*Math.PI/2)*i,t-i+Math.cos(n*Math.PI/2)*i]},{length:o,at:n=>[-e,t-i-n*o]},{length:s,at:n=>[-e+i-Math.cos(n*Math.PI/2)*i,-t+i-Math.sin(n*Math.PI/2)*i]},{length:a/2,at:n=>[-e+i+n*(e-i),-t]}],d=[],f=c/l,p=0,m=f/2;for(let e of u){for(;m<p+e.length;)d.push(e.at((m-p)/(e.length||1))),m+=f;p+=e.length}return d}function x(e,t){return{halfX:Math.min(e*y.halfX,y.maxX),halfY:Math.min(t*y.halfY,y.maxY),glyphY:t*y.glyphY,cell:Math.min(y.cellMax,Math.max(y.cellMin,t*y.cell))}}function S(e,t,n,r){let i=new _,a=g(47),o=x(n,r),s=b(o.halfX,o.halfY,y.corner,y.pitch),c=b(o.halfX-y.inset,o.halfY-y.inset,y.corner-y.inset*.6,y.pitch);return e.forEach((e,n)=>{if(s.forEach(([e,t],r)=>i.add(e,t,n,y.dot,.9,a(),-1,0,e===0?r%2?1:-1:Math.sign(e))),c.forEach(([e,t],r)=>i.add(e,t,n,y.dot*.8,.26,a(),-1,0,e===0?r%2?1:-1:Math.sign(e))),!e)return;let r=(t-1)/2;for(let s=0;s<t;s++)for(let c=0;c<t;c++){let l=e[s*t+c];l<=0||i.add((c-r)*o.cell,o.glyphY+(s-r)*o.cell,n,o.cell*y.fill/2,Math.min(1,l),a(),s/(t-1),1,c<t/2?-1:1)}}),i.done()}var ee={half:1.06,rows:17,cols:29,ring:.16,rings:60,dot:3.1},C=ee.ring*ee.rings;function te(e=1){let t=new _,n=g(23),{rows:r,cols:i,ring:a,rings:o,dot:s}=ee,c=Array.from({length:r*2},()=>n()),l=Array.from({length:i*2},()=>n());for(let u=0;u<o;u+=e){let e=u*a;for(let i=0;i<r;i++){let a=-1+2*i/(r-1);t.add(-1,a,e,s,.5+.5*n(),n(),c[i],0,0),t.add(1,a,e,s,.5+.5*n(),n(),c[r+i],0,0)}for(let r=1;r<i-1;r++){let a=-1+2*r/(i-1);t.add(a,1,e,s,.5+.5*n(),n(),l[r],0,1),t.add(a,-1,e,s,.5+.5*n(),n(),l[i+r],0,2)}}return t.done()}var w={count:1400,period:14,inner:1.3,outer:5.2},T={count:220,period:6};function ne(){let e=new _,t=g(71),n=0;for(;n<w.count;){let r=(t()*2-1)*w.outer,i=(t()*2-1)*w.outer;Math.max(Math.abs(r),Math.abs(i))<w.inner||(e.add(r,i,t()*w.period,1.8+2.4*t(),.25+.5*t(),t(),0),n++)}return e.done()}function E(){let e=new _,t=g(89);for(let n=0;n<T.count;n++)e.add((t()*2-1)*.92,(t()*2-1)*.92,t()*T.period,1.1+2.2*t(),.2+.4*t(),t(),0);return e.done()}function re(e,t,n){let r=e.createProgram();for(let[i,a]of[[e.VERTEX_SHADER,t],[e.FRAGMENT_SHADER,n]]){let t=e.createShader(i);if(e.shaderSource(t,a),e.compileShader(t),!e.getShaderParameter(t,e.COMPILE_STATUS))throw Error(e.getShaderInfoLog(t)??`shader`);e.attachShader(r,t),e.deleteShader(t)}if(e.linkProgram(r),!e.getProgramParameter(r,e.LINK_STATUS))throw Error(e.getProgramInfoLog(r)??`link`);return r}function ie(e,t,n){return Object.fromEntries(n.map(n=>[n,e.getUniformLocation(t,`u_${n}`)]))}var D=14,O=.4,k=1.5,ae=[`view`,`focal`,`cam`,`rot`,`time`,`px`,`kind`,`scale`,`off`,`size`,`z`,`span`,`streak`,`gain`,`stops`,`mark`,`tee`,`door`,`look`,`tint`,`neutral`,`accent`],oe=[`res`,`px`,`pass`,`time`,`pitch`,`col`,`pool`,`ring`,`vp`,`veil`,`warm`,`white`,`accent`,`cool`,`neutral`,`mist`,`black`];function se(e,t,n){let r=e.getContext(`webgl2`,{alpha:!0,antialias:!1,depth:!1,stencil:!1,premultipliedAlpha:!0,powerPreference:`high-performance`});if(!r)return null;let i,a;try{i=re(r,f,p),a=re(r,m,h)}catch{return null}let o=ie(r,i,ae),s=ie(r,a,oe),c=r.getExtension(`WEBGL_debug_renderer_info`),l=String(c?r.getParameter(c.UNMASKED_RENDERER_WEBGL):r.getParameter(r.RENDERER)),u=/swiftshader|llvmpipe|software|basic render/i.test(l),d=r.createBuffer();r.bindBuffer(r.ARRAY_BUFFER,d),r.bufferData(r.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),r.STATIC_DRAW);let g=new Map,_=1,v=1,y=1;r.disable(r.DEPTH_TEST),r.enable(r.BLEND),r.blendFunc(r.ONE,r.ONE_MINUS_SRC_ALPHA),r.clearColor(0,0,0,0);let b=(e,t=1)=>{let n=g.get(e),i=n?Math.floor(n.count*t):0;!n||i<1||(r.bindVertexArray(n.vao),r.drawArraysInstanced(r.TRIANGLE_STRIP,0,4,i))};return{software:u,resize(t,n,r){_=Math.max(1,t),v=Math.max(1,n),y=r;let i=Math.max(1,Math.round(_*r)),a=Math.max(1,Math.round(v*r));(e.width!==i||e.height!==a)&&(e.width=i,e.height=a)},layer(e,t){let n=g.get(e);if(!n){let t=r.createVertexArray(),i=r.createBuffer();r.bindVertexArray(t),r.bindBuffer(r.ARRAY_BUFFER,d),r.enableVertexAttribArray(0),r.vertexAttribPointer(0,2,r.FLOAT,!1,0,0),r.bindBuffer(r.ARRAY_BUFFER,i),[[1,3,0],[2,4,12],[3,2,28]].forEach(([e,t,n])=>{r.enableVertexAttribArray(e),r.vertexAttribPointer(e,t,r.FLOAT,!1,36,n),r.vertexAttribDivisor(e,1)}),r.bindVertexArray(null),n={vao:t,buffer:i,count:0},g.set(e,n)}r.bindBuffer(r.ARRAY_BUFFER,n.buffer),r.bufferData(r.ARRAY_BUFFER,t,r.STATIC_DRAW),n.count=t.length/9},draw(c){r.viewport(0,0,e.width,e.height),r.clear(r.COLOR_BUFFER_BIT),r.useProgram(a),r.bindVertexArray(null),r.uniform2f(s.res,e.width,e.height),r.uniform1f(s.px,y),r.uniform1f(s.time,c.time),r.uniform1f(s.pitch,n),r.uniform3fv(s.accent,t.accent),r.uniform3fv(s.cool,t.cool),r.uniform3fv(s.neutral,t.neutral),r.uniform3fv(s.mist,t.mist),r.uniform3fv(s.black,t.black);let l=_/2,u=v/2;r.uniform4f(s.col,l+c.column[0],u+c.column[1],u+c.column[2],c.column[3]),r.uniform3f(s.pool,l+c.pool[0],u+c.pool[1],c.pool[2]),r.uniform4f(s.ring,l+c.ring[0],u+c.ring[1],c.ring[2],c.ring[3]),r.uniform4f(s.vp,l+c.vp[0],u+c.vp[1],c.vp[2],c.vp[3]),r.uniform1f(s.veil,c.veil),r.uniform1f(s.warm,c.warm),r.uniform1i(s.pass,0),r.drawArrays(r.TRIANGLES,0,3),r.useProgram(i),r.uniform2f(o.view,_,v),r.uniform1f(o.focal,c.focal),r.uniform3f(o.cam,c.camX,c.camY,c.camZ),r.uniform4f(o.rot,Math.cos(c.yaw),Math.sin(c.yaw),Math.cos(c.pitch),Math.sin(c.pitch)),r.uniform1f(o.time,c.time),r.uniform1f(o.px,y),r.uniform4fv(o.stops,c.stops),r.uniform4f(o.mark,c.fly,c.sinceTouch,c.orderSpan,+!!c.lit),r.uniform1f(o.tee,c.tee),r.uniform3fv(o.neutral,t.neutral),r.uniform3fv(o.accent,t.accent),r.uniform1f(o.door,c.door),c.corridor>.002&&(r.uniform1i(o.kind,1),r.uniform2f(o.scale,c.halfX,c.halfY),r.uniform2f(o.off,0,0),r.uniform1f(o.size,1),c.detail>0&&(r.uniform2f(o.span,-1e6,1e6),r.uniform4f(o.z,w.period,O,.012,w.period*.9),r.uniform1f(o.streak,c.streak*O),r.uniform1f(o.gain,c.corridor*.7),r.uniform4f(o.look,0,.3,0,1),r.uniform1f(o.tint,.5),b(`far`,c.detail)),r.uniform2f(o.span,c.from,c.to),r.uniform4f(o.z,C,1,0,C*.92),r.uniform1f(o.streak,c.streak),r.uniform1f(o.gain,c.corridor),r.uniform4f(o.look,1,0,1,.35),r.uniform1f(o.tint,1),b(`walls`),r.uniform1i(o.kind,2),r.uniform2f(o.scale,1,1),r.uniform4f(o.z,1,1,0,D),r.uniform4f(o.look,0,0,1,.2),b(`gates`),c.detail>0&&(r.uniform1i(o.kind,1),r.uniform2f(o.scale,c.halfX,c.halfY),r.uniform2f(o.span,-1e6,1e6),r.uniform4f(o.z,T.period,k,.05,T.period*.85),r.uniform1f(o.streak,c.streak*k),r.uniform1f(o.gain,c.corridor*.6),r.uniform4f(o.look,0,.5,0,1),r.uniform1f(o.tint,.5),b(`dust`,c.detail))),c.camZ<1.2&&(r.uniform1i(o.kind,0),r.uniform2f(o.scale,c.markUnit,c.markUnit),r.uniform2f(o.off,c.markX,c.markY),r.uniform1f(o.size,c.markUnit),r.uniform4f(o.z,1,1,0,1e6),r.uniform1f(o.streak,0),r.uniform1f(o.gain,1),r.uniform4f(o.look,0,0,0,0),r.uniform1f(o.tint,0),b(`mark`)),c.white[2]>.5&&(r.useProgram(a),r.bindVertexArray(null),r.uniform4f(s.white,l+c.white[0],u+c.white[1],c.white[2],c.white[3]),r.uniform1i(s.pass,1),r.drawArrays(r.TRIANGLES,0,3))},destroy(){for(let e of g.values())r.deleteBuffer(e.buffer),r.deleteVertexArray(e.vao);g.clear(),r.deleteBuffer(d),r.deleteProgram(i),r.deleteProgram(a)}}}var A=`nextgen:ses`,ce=.5,j=[392,440,523.25,587.33],M=()=>{try{return localStorage.getItem(A)===`1`}catch{return!1}},le=e=>{try{e?localStorage.setItem(A,`1`):localStorage.removeItem(A)}catch{}};function ue(){let e=window.AudioContext??window.webkitAudioContext;if(!e)return null;let t=M(),n=null,r=null,i=null,a=null,o=null,s=()=>{if(n){n.state===`suspended`&&n.resume();return}n=new e,r=n.createGain(),r.gain.value=ce,r.connect(n.destination),i=n.createBuffer(1,n.sampleRate*2,n.sampleRate);let t=i.getChannelData(0);for(let e=0;e<t.length;e++)t[e]=Math.random()*2-1;let s=n.createBufferSource();s.buffer=i,s.loop=!0,o=n.createBiquadFilter(),o.type=`bandpass`,o.frequency.value=320,o.Q.value=.7,a=n.createGain(),a.gain.value=0,s.connect(o).connect(a).connect(r),s.start()},c=()=>{n&&(a?.gain.setTargetAtTime(0,n.currentTime,.05),n.suspend())},l=()=>{t&&s(),removeEventListener(`pointerdown`,l),removeEventListener(`keydown`,l)};t&&(addEventListener(`pointerdown`,l),addEventListener(`keydown`,l));let u=()=>t&&n!==null&&n.state===`running`,d=(e,t,a,o,s,c,l=1)=>{if(!n||!r||!i)return;let u=n.createBufferSource();u.buffer=i;let d=n.createBiquadFilter();d.type=o,d.Q.value=l,d.frequency.setValueAtTime(s,e),d.frequency.exponentialRampToValueAtTime(c,e+t);let f=n.createGain();f.gain.setValueAtTime(1e-4,e),f.gain.exponentialRampToValueAtTime(a,e+Math.min(.08,t*.3)),f.gain.exponentialRampToValueAtTime(1e-4,e+t),u.connect(d).connect(f).connect(r),u.start(e,Math.random()*1.2,t+.05)},f=(e,t,i,a,o=`sine`,s)=>{if(!n||!r)return;let c=n.createOscillator();c.type=o,c.frequency.setValueAtTime(t,e),s&&c.frequency.exponentialRampToValueAtTime(s,e+i);let l=n.createGain();l.gain.setValueAtTime(1e-4,e),l.gain.exponentialRampToValueAtTime(a,e+.012),l.gain.exponentialRampToValueAtTime(1e-4,e+i),c.connect(l).connect(r),c.start(e),c.stop(e+i+.05)};return{get on(){return t},toggle(){return t=!t,le(t),t?(s(),n&&f(n.currentTime+.02,880,.09,.05,`triangle`)):c(),t},wind(e){if(!u()||!n||!a||!o)return;let t=n.currentTime;a.gain.setTargetAtTime(e*.11,t,.12),o.frequency.setTargetAtTime(280+e*900,t,.18)},pass(e){if(!u()||!n)return;let t=n.currentTime;e?d(t,.55,.2,`bandpass`,380,2600,1.4):d(t,.55,.16,`bandpass`,2200,340,1.4),f(t,96,.3,.2,`sine`,44)},arrive(e){if(!u()||!n)return;let t=n.currentTime;for(let e=0;e<5;e++)d(t+e*.042,.022,.07,`highpass`,3200,5200,.6);let r=j[e%j.length];f(t+.24,r,.5,.055,`triangle`),f(t+.34,r*1.5,.6,.04,`triangle`)},open(){if(!u()||!n)return;let e=n.currentTime;d(e,1.5,.14,`lowpass`,300,7e3,.5);for(let[t,n]of[261.63,392,523.25].entries())f(e+.15+t*.09,n,1.4,.035,`sine`)},tick(){u()&&n&&d(n.currentTime,.02,.06,`highpass`,2600,4200,.6)},close(){removeEventListener(`pointerdown`,l),removeEventListener(`keydown`,l),n&&n.close(),n=null}}}var N={first:1.05,step:.75,exit:.7,cover:1},P=e=>4*(e+1),F=e=>N.first+e*N.step,I=e=>F(Math.max(0,e-1))+N.exit,L=(e,t=0,n=1)=>e<t?t:e>n?n:e,R=(e,t,n)=>e+(t-e)*n,z=(e,t,n)=>{let r=L((n-e)/(t-e||1e-6));return r*r*(3-2*r)},B=e=>e*e*e*(e*(6*e-15)+10),de=.14,fe=e=>R(B(e),e,de);function pe(e,t){let n=0,r=-1;for(let i=0;i<t;i++){let t=F(i),a=P(i)-1;if(e<=t)return R(r,a,fe(L((e-n)/(t-n))));n=t,r=a}let i=I(t);return e<=i?R(r,r+4,fe(L((e-n)/(i-n||1)))):r+4+(e-i)*.4}function me(e){if(e<=.4||e>=3.5)return{scale:1,opacity:0,blur:0};let t=z(3.4,1.7,e)*z(.42,.78,e),n=9*z(1.3,3.2,e)+4*z(.8,.45,e);return{scale:1/e,opacity:t,blur:n}}var V={drop:.12,touch:.78,land:.98,span:1.25,retract:1.7,done:2.7,ring:.95},he=2,ge=.9,_e=.09,ve=.165,H={perSpeed:.032,max:.3,settle:.14},U={yaw:2.4,pitch:1.6,shift:14,follow:.22,rest:.4},ye={x:.5,y:.4,wx:.31,wy:.23},be=18,xe=Math.PI/180,W={lead:.15,time:1.1,gain:.7,flash:1.4,streak:.16},Se=6,Ce={gain:.5,breath:.9},we=.42,Te=null,Ee=(e,t)=>{let n=/^#?([0-9a-f]{6})/i.exec(e.trim());if(!n)return t;let r=parseInt(n[1],16);return[(r>>16)/255,(r>>8&255)/255,(r&255)/255]};function De(e){let t=getComputedStyle(e),n=(e,n)=>Ee(t.getPropertyValue(e),n);return{palette:{neutral:n(`--color-paper`,[.93,.94,.93]),accent:n(`--color-orange`,[1,.35,.12]),cool:n(`--color-cyan`,[.18,.84,1]),mist:n(`--color-mist`,[.98,.98,.97]),black:n(`--color-black`,[.02,.02,.03])},pitch:parseFloat(t.getPropertyValue(`--dot-pitch`))||8}}var G=null;function Oe({root:e,stage:t,canvas:i,onStuck:a}){let{palette:o,pitch:s}=De(t);if(G??=se(i,o,s),!G)return null;let c=G,l=e.querySelector(`[data-opening-sign] svg`),u=e.querySelector(`[data-opening-intro]`),f=e.querySelector(`[data-opening-paper]`),p=[...e.querySelectorAll(`[data-opening-stop]`)],m=e.querySelector(`[data-opening-rail]`),h=m?[...m.querySelectorAll(`[data-opening-rail-stop]`)]:[],g=m?[...m.querySelectorAll(`[data-opening-rail-link]`)]:[],_=e.querySelector(`[data-opening-sound]`);Te??=ue();let b=Te;_&&(_.hidden=!b,_.setAttribute(`aria-pressed`,String(b?.on??!1)));let x=Math.min(p.length,4),C=(Number(e.dataset.screens)||6)-1,w=I(x),T=[1e6,1e6,1e6,1e6];for(let e=0;e<x;e++)T[e]=P(e);let re=x?P(x-1):0,ie=p.slice(0,x).map(e=>e.dataset.glyph?n(e.dataset.glyph).rest():null);c.layer(`mark`,v()),c.layer(`walls`,te()),c.layer(`far`,ne()),c.layer(`dust`,E());let D=1,O=1,k=0,ae=0,oe=0,A=1,ce=d(c.software?2:0,()=>j(),()=>a());function j(){let n=t.getBoundingClientRect();if((n.width!==D||n.height!==O)&&c.layer(`gates`,S(ie,48,n.width,n.height)),D=n.width,O=n.height,k=e.getBoundingClientRect().top+scrollY,l){let e=l.getBoundingClientRect();ae=e.left+e.width/2-(n.left+D/2),oe=e.top+e.height/2-(n.top+O/2),A=e.width/36}c.resize(D,O,Math.min(devicePixelRatio||1,he)*r[ce.tier].scale)}j();let M=new ResizeObserver(j);M.observe(t);let le=()=>L((scrollY-k)/O,0,C),B=le(),de=B>.15,fe=0,Ee=document.documentElement,Oe=document.querySelector(`[data-loader]`)?()=>!Ee.classList.contains(`is-loaded`):()=>!1,ke=performance.now(),K=0,q=!1,J=!0,Ae=!0,je=NaN,Me=0,Ne=matchMedia(`(hover: none)`).matches,Pe=0,Fe=0,Ie=0,Le=0,Re=null,ze=-1,Be=-1,Ve=p.map(()=>!1),He=!1,Ue=-1,We=g.map(()=>-1),Y=-1,Ge=-10,Ke=1,qe=!1,Je=!1,X={time:0,focal:1,camX:0,camY:0,camZ:-1,yaw:0,pitch:0,streak:0,markX:0,markY:0,markUnit:1,tee:0,fly:0,sinceTouch:0,orderSpan:V.span,lit:de,corridor:0,halfX:1,halfY:1,from:.5,to:re+4,stops:T,door:0,detail:1,column:[0,0,0,0],pool:[0,0,0],ring:[0,0,0,0],vp:[0,0,1,0],veil:0,warm:0,white:[0,0,0,1]},Ye=(e,t,n)=>{let r=X.focal,i=e-X.camX,a=t-X.camY,o=n*r,s=Math.cos(X.yaw),c=Math.sin(X.yaw),l=Math.cos(X.pitch),u=Math.sin(X.pitch),d=i*s-o*c,f=i*c+o*s,p=a*l-f*u,m=a*u+f*l,h=r/Math.max(m,1);return[d*h,p*h,h]};function Xe(n){let i=n-ke;ke=n,ce.sample(i);let a=Math.min(Math.max(i,0)/1e3,.1);Oe()||(fe+=a);let o=fe,s=le();B+=(s-B)*(1-Math.exp(-a/_e)),Math.abs(s-B)<5e-4&&(B=s);let l=pe(B,x);X.time=o,X.focal=ge*O,X.camZ=l;let d=Number.isNaN(je)||a<=0?0:(l-je)/a;je=l,Me+=(d-Me)*(1-Math.exp(-a/H.settle)),X.streak=L(Me*H.perSpeed,-H.max,H.max),X.detail=r[ce.tier].detail,X.halfX=D/2*ee.half,X.halfY=O/2*ee.half,X.door=D*y.halfX,X.corridor=z(-.7,.4,l),Ne&&!Re&&(Pe=Math.sin(o*ye.wx)*ye.x,Fe=Math.sin(o*ye.wy+1.3)*ye.y);let v=1-Math.exp(-a/U.follow);Ie+=(Pe-Ie)*v,Le+=(Fe-Le)*v;let S=R(U.rest,1,X.corridor);X.yaw=Ie*U.yaw*xe*S,X.pitch=Le*U.pitch*xe*S,X.camX=Ie*U.shift*S,X.camY=Le*U.shift*.6*S;let[C,te]=Ye(0,0,1e5),ne=1-z(-1,-.25,l);X.markX=ae*ne,X.markY=oe*ne,X.markUnit=A,X.fly=z(-.55,.2,l);let[E,ie,k]=Ye(X.markX,X.markY,Math.max(.2,-l)),se=A*k,j=de?V.done+1:o,M=1-z(.02,.3,B),ue=-O/2-120,P=ie+1.8*se,I=ie+18*se,he=L((j-V.drop)/(V.touch-V.drop)),be=L((j-V.touch)/(V.land-V.touch)),Te=j<V.touch?R(ue,P,he**2.2):R(P,I+10,be),Ee=R(ue-200,I+60,z(V.retract,V.done,j)),De=z(V.drop,V.drop+.2,j)*(1-z(V.retract+.35,V.done,j))*M,G=.86+.14*Math.sin(o*Ce.breath),K=z(V.done-.5,V.done+.7,j)*Ce.gain*G*M;X.column=K>De?[E,P,ue-200,K]:[E,Te,Ee,De],X.tee=z(V.touch,V.land+.2,j)*(1-z(V.retract,V.done,j)),X.pool=[E,I+22,z(V.touch,V.done,j)*M],X.sinceTouch=j-V.touch;let q=L((j-V.touch)/V.ring);X.ring=[E,P,24+620*(1-(1-q)**2),j>V.touch?(1-q)**1.6*.9*M:0],X.veil=z(-.85,.3,l)*.92;let J=0;for(let e=0;e<x;e++)J=Math.max(J,Math.exp(-(((l+1-T[e])/.85)**2)));X.warm=J;let Xe=z(re+4-5,re+4-1.2,l);X.vp=[C,te,(70+260*Xe)*(O/900),X.corridor*(.3+.9*Xe)];let Z=z(w-we,w,B),Q=Math.hypot(D,O)*.62;X.white=[C,te,Z>0?Z**1.6*Q*1.9:0,40+Z*Q*.7];let $=0;for(let e=0;e<x;e++)l>T[e]-W.lead&&$++;Y>=0&&$!==Y&&(Ge=o,Ke=$>Y?1:-1,b?.pass(Ke>0)),$!==Y&&(e.dataset.gate=String($)),Y=$;let Ze=L((o-Ge)/W.time);if(Ze<1&&X.ring[3]<=.001){let e=1-Ze,t=1-e**1.7,n=Ke>0?t:1-t;X.ring=[C,te,X.door*.25+n*Q,e**1.5*W.gain*(1-Z)],X.vp=[X.vp[0],X.vp[1],X.vp[2],X.vp[3]*(1+W.flash*e**2)],X.streak=L(X.streak+Ke*W.streak*e**2,-H.max,H.max)}b?.wind(L(Math.abs(Me)/Se)*X.corridor*(1-Z)),Z>.05!==qe&&(qe=Z>.05,qe&&B<w&&b?.open()),(Z<1||Be<1)&&c.draw(X);let Qe=z(0,.24,B);u&&Qe!==ze&&(ze=Qe,u.style.setProperty(`--exit`,Qe.toFixed(3)));for(let e=0;e<p.length;e++){let t=p[e],n=(e<x?T[e]:1e6)-l,r=me(n);if(r.opacity<.004){Ve[e]&&(Ve[e]=!1,t.style.opacity=`0`);continue}Ve[e]=!0;let[i,a,o]=Ye(0,ve*O,n);t.style.transform=`translate(-50%, -50%) translate(${i.toFixed(1)}px, ${a.toFixed(1)}px) scale(${o.toFixed(4)})`,t.style.opacity=r.opacity.toFixed(3);let s=Math.round(r.blur*2)/2;t.style.filter=s>0?`blur(${s}px)`:``}if(m){let e=B>F(0)-.55&&Z<.2;e!==He&&(He=e,m.toggleAttribute(`data-on`,e));let t=L(Math.round((B-F(0))/N.step),0,x-1);t!==Ue&&(Ue>=0&&e&&b?.arrive(t),Ue=t,h.forEach((e,n)=>{n===t?e.setAttribute(`aria-current`,`step`):e.removeAttribute(`aria-current`),e.toggleAttribute(`data-passed`,n<t)})),g.forEach((e,t)=>{let n=Math.round(L((B-F(t))/N.step)*50)/50;n!==We[t]&&(We[t]=n,e.style.setProperty(`--fill`,String(n)))})}_&&Z<.2!==Je&&(Je=Z<.2,_.toggleAttribute(`data-on`,Je));let $e=Z>=.5;$e===Ae&&(Ae=!$e,t.classList.toggle(`theme-dark`,Ae));let et=z(.8,1,Z);f&&et!==Be&&(Be=et,f.style.opacity=et.toFixed(3))}let Z=e=>{K=0,q&&(Xe(e),K=requestAnimationFrame(Z))},Q=()=>{let e=J&&!document.hidden;e&&!q?(q=!0,ke=performance.now(),ce.rest(),K=requestAnimationFrame(Z)):!e&&q&&(q=!1,cancelAnimationFrame(K),K=0,b?.wind(0))},$=new IntersectionObserver(e=>{J=e[e.length-1].isIntersecting,Q()});$.observe(e),document.addEventListener(`visibilitychange`,Q);let Ze=e=>{e.pointerType===`mouse`&&(Pe=L(e.clientX/innerWidth*2-1,-1,1),Fe=L(e.clientY/innerHeight*2-1,-1,1))},Qe=()=>{Pe=Fe=0},$e=e=>{e.gamma!=null&&e.beta!=null&&(Re??={gamma:e.gamma,beta:e.beta},Pe=L((e.gamma-Re.gamma)/be,-1,1),Fe=L((e.beta-Re.beta)/be,-1,1))};Ne?addEventListener(`deviceorientation`,$e):(addEventListener(`pointermove`,Ze,{passive:!0}),document.documentElement.addEventListener(`pointerleave`,Qe));let et=e=>{let t=e.target.closest(`[data-opening-rail-stop]`),n=t?h.indexOf(t):-1;n<0||(b?.tick(),scrollTo({top:Math.round(k+F(n)*O),behavior:`smooth`}))};m?.addEventListener(`click`,et);let tt=()=>{b&&_&&_.setAttribute(`aria-pressed`,String(b.toggle()))};return _?.addEventListener(`click`,tt),Q(),{stop(){q=!1,cancelAnimationFrame(K),$.disconnect(),M.disconnect(),document.removeEventListener(`visibilitychange`,Q),removeEventListener(`deviceorientation`,$e),removeEventListener(`pointermove`,Ze),document.documentElement.removeEventListener(`pointerleave`,Qe),u?.style.removeProperty(`--exit`);for(let e of p)e.style.transform=e.style.opacity=e.style.filter=``;f&&(f.style.opacity=``),m?.removeEventListener(`click`,et),_?.removeEventListener(`click`,tt),_?.removeAttribute(`data-on`),b?.wind(0),m?.removeAttribute(`data-on`),delete e.dataset.gate;for(let e of h)e.removeAttribute(`aria-current`),e.removeAttribute(`data-passed`);for(let e of g)e.style.removeProperty(`--fill`);t.classList.add(`theme-dark`)}}}function ke(){G=null}var K=`(prefers-reduced-motion: reduce)`,q=document.querySelector(`[data-opening]`);q&&J(q);function J(e){let t=e.querySelector(`[data-opening-stage]`),n=e.querySelector(`[data-opening-canvas]`);if(!t||!n){e.dataset.mode=`static`;return}let r=matchMedia(K),i=null,a=!1,o=()=>{let s=!r.matches&&!a&&`IntersectionObserver`in window&&`ResizeObserver`in window;s&&!i?(i=Oe({root:e,stage:t,canvas:n,onStuck:()=>{a=!0,o()}}),i||(a=!0)):!s&&i&&(i.stop(),i=null),e.dataset.mode=i?`live`:`static`};n.addEventListener(`webglcontextlost`,e=>{e.preventDefault(),ke(),a=!0,o()}),n.addEventListener(`webglcontextrestored`,()=>{a=!1,o()}),r.addEventListener(`change`,o),o()}