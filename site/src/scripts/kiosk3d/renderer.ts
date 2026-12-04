// Kiosk3D çizicisi: bağımlılıksız küçük bir WebGL2 çizici. İki program çalıştırır:
//   1. zemin - taban izdüşümünün yumuşak gölge lekesi, sahne ışığının zemindeki havuzu ve ekran parıltısı;
//   2. model - köşe/normal tamponundan çizilen gövdeler: yumuşak yönlü ana ışık + ortam + arkadan kenar ışığı,
//      parlak yüzeylerde yansıma, ekranın çevresine vuran ışığı, ışıyan ekran dokusu.
// Hareketli gövdeler (fiş, çekmece) her karede kendi dönüşümünü, kesme düzlemini ve opaklığını alır (Pose);
// dokunuş halkası dokuyu yeniden boyamadan gölgelendiricide çizilir (Ripple).
// Işık modeli ve katsayılar bu proje için yazıldı; renkler çağırandan (CSS belirteçleri) gelir.
import { type Mat4, type Vec3, lookAt, multiply, normalize, perspective, rotationY, transformDir, transformPoint } from './math';
import { STRIDE, buildMesh } from './mesh';
import { LIGHTS, MATERIALS, type Material, type Model } from './model';

export type Rgb = [number, number, number];

export interface Palette {
  /** Malzeme renkleri (sRGB, 0-1). screen ve receipt dokudan okunur. */
  materials: Record<Exclude<Material, 'screen' | 'receipt'>, Rgb>;
  key: Rgb;
  rim: Rgb;
  /** Ekranın çevreye ve zemine vurduğu ışık. */
  glow: Rgb;
  /** Zemin gece mi: ışık havuzu ve parıltı yalnız koyu zeminde belirgindir. */
  dark: boolean;
}

/** Hareketli bir gövdenin o karedeki duruşu (model uzayında). */
export interface Pose {
  matrix?: Mat4;
  /** Kesme düzlemi [nx, ny, nz, d]: n·p + d < 0 olan parça çizilmez (fişin yuvanın içinde kalan kısmı). */
  clip?: [number, number, number, number];
  /** 1'in altında gövde saydamlaşır (koparılan fiş). */
  alpha?: number;
  hidden?: boolean;
}

/** Dokunuş halkası: atlas pikselinde merkez ve yarıçap; `box` halkanın taşamayacağı bölgedir. */
export interface Ripple {
  x: number;
  y: number;
  radius: number;
  alpha: number;
  box: [number, number, number, number];
  color: Rgb;
}

export interface View {
  yaw: number;
  elevation: number;
  /** Durum ışığının nabzı, 0-1. */
  pulse: number;
  /** Durum ışığının rengi (verilmezse vurgu rengi). */
  light?: Rgb;
  poses?: Record<string, Pose>;
  ripple?: Ripple | null;
}

export interface Renderer {
  resize(width: number, height: number): void;
  setTexture(source: TexImageSource): void;
  draw(view: View): void;
  isLost(): boolean;
}

// Yüzey tablosu: tür (0 ışık alan düz renk, 1 ışıyan doku, 2 ışık alan doku, 3 ışıyan düz renk),
// yansıma gücü, parlaklık üssü, ışıma çarpanı. Sıra MATERIALS ile aynıdır.
const SURFACES: Record<Material, [number, number, number, number]> = {
  body: [0, 0.3, 36, 0],
  trim: [0, 0.45, 70, 0],
  glass: [0, 1, 220, 0],
  accent: [3, 0, 1, 1.5],
  slot: [0, 0.04, 8, 0],
  screen: [1, 0.35, 260, 1],
  receipt: [2, 0.04, 8, 0],
};

const MODEL_VERTEX = `#version 300 es
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUv;
layout(location = 3) in float aMaterial;
uniform mat4 uViewProjection;
uniform mat4 uModel;
out vec3 vPosition;
out vec3 vNormal;
out vec2 vUv;
flat out int vMaterial;
void main() {
  vec4 world = uModel * vec4(aPosition, 1.0);
  vPosition = world.xyz;
  vNormal = mat3(uModel) * aNormal;
  vUv = aUv;
  vMaterial = int(aMaterial + 0.5);
  gl_Position = uViewProjection * world;
}`;

const MODEL_FRAGMENT = `#version 300 es
precision highp float;
in vec3 vPosition;
in vec3 vNormal;
in vec2 vUv;
flat in int vMaterial;
uniform vec3 uEye;
uniform vec3 uColor[${MATERIALS.length}];
uniform vec4 uSurface[${MATERIALS.length}];
uniform sampler2D uAtlas;
uniform vec3 uKeyDir;
uniform vec3 uRimDir;
uniform vec3 uKeyColor;
uniform vec3 uRimColor;
uniform vec3 uGlowAt;
uniform vec3 uGlowColor;
uniform float uPulse;
uniform vec4 uClip;
uniform float uAlpha;
uniform vec2 uAtlasSize;
uniform vec4 uRipple;
uniform vec4 uRippleBox;
uniform vec3 uRippleColor;
out vec4 outColor;

void main() {
  if (dot(vec4(vPosition, 1.0), uClip) < 0.0) discard;
  vec4 surface = uSurface[vMaterial];
  int kind = int(surface.x + 0.5);
  vec3 base = uColor[vMaterial];
  vec3 texel = vec3(0.0);
  if (kind == 1 || kind == 2) {
    texel = pow(texture(uAtlas, vUv).rgb, vec3(2.2));
    // Dokunuş halkası: büyüyen ince halka ve içinde sönen leke.
    vec2 px = vUv * uAtlasSize;
    if (uRipple.w > 0.0 && px.x > uRippleBox.x && px.x < uRippleBox.z && px.y > uRippleBox.y && px.y < uRippleBox.w) {
      float d = distance(px, uRipple.xy);
      float ring = smoothstep(5.0, 1.5, abs(d - uRipple.z));
      float disc = smoothstep(uRipple.z, uRipple.z * 0.35, d) * 0.3;
      texel = mix(texel, uRippleColor, clamp(max(ring, disc) * uRipple.w, 0.0, 1.0));
    }
  }
  if (kind == 2) base = texel;

  vec3 n = normalize(vNormal);
  vec3 v = normalize(uEye - vPosition);
  float facing = max(dot(n, v), 0.0);
  float fresnel = pow(1.0 - facing, 4.0);

  // Ana ışık: sarmalı (yarım Lambert karesi) dağılım, gölge tarafı sert kesilmez.
  float wrap = clamp(dot(n, uKeyDir) * 0.5 + 0.5, 0.0, 1.0);
  float diffuse = wrap * wrap;
  float keySpec = pow(max(dot(n, normalize(uKeyDir + v)), 0.0), surface.z) * surface.y;
  // Ortam: yukarı bakan yüzey daha çok ışık alır.
  float ambient = mix(0.14, 0.4, n.y * 0.5 + 0.5);
  // Kenar ışığı: arkadan gelir, bakışa teğet yüzeylerde belirir.
  float rimWrap = clamp(dot(n, uRimDir) * 0.6 + 0.4, 0.0, 1.0);
  float rim = rimWrap * rimWrap * (0.12 + 0.88 * fresnel);
  float rimSpec = pow(max(dot(n, normalize(uRimDir + v)), 0.0), surface.z * 0.4) * surface.y;
  // Ekranın çevresine vurduğu ışık (noktasal, uzaklıkla söner).
  vec3 toGlow = uGlowAt - vPosition;
  float glow = max(dot(n, normalize(toGlow)), 0.0) / (1.0 + dot(toGlow, toGlow) * 26.0);
  // Parlak yüzeyde üstten gelen yumuşak yansıma bandı.
  float sky = smoothstep(-0.1, 0.8, reflect(-v, n).y) * fresnel * surface.y;

  vec3 color = base * uKeyColor * (ambient + diffuse)
    + uKeyColor * (keySpec + sky * 0.3)
    + uRimColor * (rim * (base * 1.4 + 0.2) + rimSpec * 0.5)
    + uGlowColor * glow * (base + 0.02);

  if (kind == 1) {
    // Ekran: kendi ışığıyla parlar; eğik bakışta biraz kısılır, camı ışığı yansıtır.
    color = texel * surface.w * mix(0.6, 1.0, facing) + uKeyColor * (keySpec * 0.3 + sky * 0.25) + uRimColor * rimSpec * 0.15;
  } else if (kind == 3) {
    color = base * surface.w * uPulse + uKeyColor * fresnel * 0.2;
  }
  outColor = vec4(pow(color, vec3(1.0 / 2.2)), 1.0) * uAlpha;
}`;

const FLOOR_VERTEX = `#version 300 es
uniform mat4 uViewProjection;
uniform float uExtent;
out vec2 vFloor;
void main() {
  vec2 corner = vec2(float(gl_VertexID & 1), float((gl_VertexID >> 1) & 1)) * 2.0 - 1.0;
  vFloor = corner * uExtent;
  gl_Position = uViewProjection * vec4(vFloor.x, 0.0, vFloor.y, 1.0);
}`;

const FLOOR_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vFloor;
uniform vec2 uTurn;
uniform vec3 uFootprint;
uniform vec2 uShift;
uniform vec3 uPoolColor;
uniform vec3 uGlowColor;
uniform float uShadow;
uniform float uGlowFront;
uniform vec2 uResolution;
out vec4 outColor;

float roundedBox(vec2 p, vec2 halfSize, float radius) {
  vec2 q = abs(p) - halfSize + radius;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - radius;
}
// Dünya → model: modelin dönüşünü geri alır.
vec2 toModel(vec2 p) {
  return vec2(uTurn.x * p.x - uTurn.y * p.y, uTurn.y * p.x + uTurn.x * p.y);
}

void main() {
  vec2 p = toModel(vFloor);
  float contact = smoothstep(0.05, -0.03, roundedBox(p, uFootprint.xy, uFootprint.z));
  float spread = smoothstep(0.55, -0.12, roundedBox(toModel(vFloor - uShift), uFootprint.xy, uFootprint.z));
  float alpha = clamp(contact * 0.5 + spread * spread * 0.5, 0.0, 1.0) * uShadow;
  // Sahne ışığının zemindeki havuzu ve ekranın önüne düşen parıltı.
  float pool = exp(-dot(vFloor, vFloor * vec2(1.0, 1.5)) / 0.3);
  vec2 front = p - vec2(0.0, uGlowFront);
  float glow = exp(-dot(front, front * vec2(1.0, 2.2)) / 0.1);
  vec3 light = uPoolColor * pool + uGlowColor * glow;
  // Tuvalin kenarına yaklaşırken zemin söner: ışık ve gölge kutu gibi kesilmez.
  vec2 uv = gl_FragCoord.xy / uResolution;
  float fade = smoothstep(0.0, 0.16, uv.x) * smoothstep(0.0, 0.16, 1.0 - uv.x) * smoothstep(0.0, 0.07, uv.y);
  outColor = vec4(light * (1.0 - alpha), alpha) * fade;
}`;

const linear = (c: Rgb): Rgb => [c[0] ** 2.2, c[1] ** 2.2, c[2] ** 2.2];
const scale = (c: Rgb, k: number): Rgb => [c[0] * k, c[1] * k, c[2] * k];

function compile(gl: WebGL2RenderingContext, vertex: string, fragment: string): WebGLProgram | null {
  const program = gl.createProgram();
  if (!program) return null;
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    if (!gl.isContextLost()) console.warn('Kiosk3D:', gl.getProgramInfoLog(program));
    return null;
  }
  return program;
}

/** Tuvalde WebGL2 bağlamı açar ve modelin sahnesini kurar. WebGL2 yoksa ya da derleme başarısızsa null döner. */
export function createRenderer(canvas: HTMLCanvasElement, palette: Palette, scene: Model): Renderer | null {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, depth: true, stencil: false, premultipliedAlpha: true });
  if (!gl || gl.isContextLost()) return null;
  const model = compile(gl, MODEL_VERTEX, MODEL_FRAGMENT);
  const floor = compile(gl, FLOOR_VERTEX, FLOOR_FRAGMENT);
  if (!model || !floor) return null;

  const uniform = (program: WebGLProgram) => {
    const cache = new Map<string, WebGLUniformLocation | null>();
    return (name: string) => {
      if (!cache.has(name)) cache.set(name, gl.getUniformLocation(program, name));
      return cache.get(name) ?? null;
    };
  };
  const modelAt = uniform(model);
  const floorAt = uniform(floor);

  // Köşe tamponu: konum, normal, doku koordinatı, malzeme.
  const mesh = buildMesh(scene);
  const camera = scene.camera;
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, mesh.data, gl.STATIC_DRAW);
  const bytes = STRIDE * 4;
  [[0, 3, 0], [1, 3, 12], [2, 2, 24], [3, 1, 32]].forEach(([index, size, offset]) => {
    gl.enableVertexAttribArray(index);
    gl.vertexAttribPointer(index, size, gl.FLOAT, false, bytes, offset);
  });
  gl.bindVertexArray(null);
  const emptyVao = gl.createVertexArray();

  // Doku: tek atlas; küçülürken üç doğrusal süzme, varsa eğik bakış süzmesi.
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));

  // Değişmeyen değerler.
  const keyDir = normalize(LIGHTS.key);
  const rimDir = normalize(LIGHTS.rim);
  const key = linear(palette.key);
  const rim = linear(palette.rim);
  const glow = linear(palette.glow);
  gl.useProgram(model);
  const colors: number[] = [];
  const surfaces: number[] = [];
  for (const name of MATERIALS) {
    colors.push(...linear(name === 'screen' || name === 'receipt' ? [0, 0, 0] : palette.materials[name]));
    surfaces.push(...SURFACES[name]);
  }
  gl.uniform3fv(modelAt('uColor'), colors);
  gl.uniform4fv(modelAt('uSurface'), surfaces);
  gl.uniform3fv(modelAt('uKeyDir'), keyDir);
  gl.uniform3fv(modelAt('uRimDir'), rimDir);
  gl.uniform3fv(modelAt('uKeyColor'), scale(key, 1.15));
  gl.uniform3fv(modelAt('uRimColor'), scale(rim, 1.1));
  gl.uniform3fv(modelAt('uGlowColor'), scale(glow, 2.2));
  gl.uniform1i(modelAt('uAtlas'), 0);
  gl.uniform2f(modelAt('uAtlasSize'), scene.atlas.width, scene.atlas.height);
  gl.uniform4f(modelAt('uClip'), 0, 0, 0, 1);
  gl.uniform1f(modelAt('uAlpha'), 1);
  gl.useProgram(floor);
  gl.uniform1f(floorAt('uExtent'), 1.6);
  gl.uniform1f(floorAt('uGlowFront'), scene.glowFront);
  gl.uniform3f(floorAt('uFootprint'), scene.footprint.halfWidth, scene.footprint.halfDepth, scene.footprint.radius);
  gl.uniform2fv(floorAt('uShift'), LIGHTS.shadowShift);
  gl.uniform3fv(floorAt('uPoolColor'), scale(palette.key, palette.dark ? 0.075 : 0));
  gl.uniform3fv(floorAt('uGlowColor'), scale(palette.glow, palette.dark ? 0.11 : 0));
  gl.uniform1f(floorAt('uShadow'), palette.dark ? 0.85 : 0.3);

  const glowAt = scene.glowAt;
  const accentAt = modelAt(`uColor[${MATERIALS.indexOf('accent')}]`);
  const accent = linear(palette.materials.accent);

  gl.clearColor(0, 0, 0, 0);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  let aspect = 1;

  return {
    resize(width, height) {
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      gl.viewport(0, 0, width, height);
      aspect = width / height;
    },
    setTexture(source) {
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      gl.generateMipmap(gl.TEXTURE_2D);
    },
    draw({ yaw, elevation, pulse, light, poses, ripple }) {
      const eye: Vec3 = [
        camera.target[0],
        camera.target[1] + Math.sin(elevation) * camera.distance,
        camera.target[2] + Math.cos(elevation) * camera.distance,
      ];
      const viewProjection: Mat4 = multiply(perspective(camera.fov, aspect, camera.near, camera.far), lookAt(eye, camera.target));
      const turn = rotationY(yaw);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.enable(gl.BLEND);
      gl.useProgram(floor);
      gl.bindVertexArray(emptyVao);
      gl.uniformMatrix4fv(floorAt('uViewProjection'), false, viewProjection);
      gl.uniform2f(floorAt('uTurn'), Math.cos(yaw), Math.sin(yaw));
      gl.uniform2f(floorAt('uResolution'), canvas.width, canvas.height);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.CULL_FACE);
      gl.disable(gl.BLEND);
      gl.useProgram(model);
      gl.bindVertexArray(vao);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.uniformMatrix4fv(modelAt('uViewProjection'), false, viewProjection);
      gl.uniformMatrix4fv(modelAt('uModel'), false, turn);
      gl.uniform3fv(modelAt('uEye'), eye);
      gl.uniform3fv(modelAt('uGlowAt'), transformPoint(turn, glowAt));
      gl.uniform1f(modelAt('uPulse'), 0.72 + 0.28 * pulse);
      gl.uniform3fv(accentAt, light ? linear(light) : accent);
      if (ripple && ripple.alpha > 0) {
        gl.uniform4f(modelAt('uRipple'), ripple.x, ripple.y, ripple.radius, ripple.alpha);
        gl.uniform4fv(modelAt('uRippleBox'), ripple.box);
        gl.uniform3fv(modelAt('uRippleColor'), linear(ripple.color));
      } else {
        gl.uniform4f(modelAt('uRipple'), 0, 0, 0, 0);
      }
      gl.drawArrays(gl.TRIANGLES, 0, mesh.fixed);
      // Hareketli gövdeler: kendi dönüşümü, kesme düzlemi ve opaklığıyla.
      for (const name of Object.keys(mesh.moving)) {
        const pose = poses?.[name];
        if (pose?.hidden || (pose?.alpha !== undefined && pose.alpha <= 0)) continue;
        const [start, count] = mesh.moving[name];
        if (pose?.matrix) gl.uniformMatrix4fv(modelAt('uModel'), false, multiply(turn, pose.matrix));
        if (pose?.clip) {
          const n = transformDir(turn, [pose.clip[0], pose.clip[1], pose.clip[2]]);
          gl.uniform4f(modelAt('uClip'), n[0], n[1], n[2], pose.clip[3]);
        }
        const faded = pose?.alpha !== undefined && pose.alpha < 1;
        if (faded) {
          gl.enable(gl.BLEND);
          gl.uniform1f(modelAt('uAlpha'), pose.alpha!);
        }
        gl.drawArrays(gl.TRIANGLES, start, count);
        if (pose?.matrix) gl.uniformMatrix4fv(modelAt('uModel'), false, turn);
        if (pose?.clip) gl.uniform4f(modelAt('uClip'), 0, 0, 0, 1);
        if (faded) {
          gl.disable(gl.BLEND);
          gl.uniform1f(modelAt('uAlpha'), 1);
        }
      }
      gl.bindVertexArray(null);
    },
    isLost: () => gl.isContextLost(),
  };
}
