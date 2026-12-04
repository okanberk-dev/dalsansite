// Kiosk3D'nin durağan çizimi: aynı model (model.ts) ve aynı ekran öğeleri (ui.ts, açılış durumu) derleme anında
// dinlenme açısından izdüşürülür, satır içi SVG için çokgen listesine çevrilir. İlk boyamada ve WebGL yokken bu
// görünür; kamera ve oran çiziciyle aynı olduğundan tuval üstüne oturduğunda yerleşim kaymaz.
// Gövdeler dışbükey olduğu için arka yüzler atılınca kendi içinde sıralama gerekmez; gövdeler liste sırasıyla boyanır.
import { type Vec3, clamp, dot, lookAt, multiply, normalize, perspective, project, rotationY, sub, transformDir, transformPoint } from './math';
import { ASPECT, KIOSK, LIGHTS, type Material, type Model, type Part, STILL_BOX, partMatrix, profile } from './model';
import { type Tone, initialState } from './ui';

export type StillShape =
  | { k: 'face'; points: string; material: Material; shade: number }
  | { k: 'poly'; points: string; tone: Tone; alpha?: number; round: number }
  | { k: 'dot'; cx: number; cy: number; r: number; tone: Tone; alpha?: number }
  /** İşaret 40 birimlik kutusuyla `matrix` ile yerine oturur (yerel doğrusal yaklaşım, yazıdaki gibi). */
  | { k: 'mark'; matrix: string; tone: Tone; eye: Tone }
  | { k: 'text'; matrix: string; text: string; size: number; weight: number; anchor: 'start' | 'middle' | 'end'; tone: Tone };

const fix = (n: number, digits = 1) => String(+n.toFixed(digits));

let serial = 0;
/** Sayfada birden çok model olabilir: her biri açıklama kimliği için sıra numarası alır. */
export const nextSerial = () => ++serial;

export function stillScene(model: Model = KIOSK) {
  const { camera, footprint } = model;
  const eye: Vec3 = [
    camera.target[0],
    camera.target[1] + Math.sin(camera.elevation) * camera.distance,
    camera.target[2] + Math.cos(camera.elevation) * camera.distance,
  ];
  const viewProjection = multiply(perspective(camera.fov, ASPECT, camera.near, camera.far), lookAt(eye, camera.target));
  const turn = rotationY(model.restYaw);
  const faces = model.faces(initialState());
  const parts = model.parts.map((part) => (model.still ? model.still(part) : part)).filter((part): part is Part => !!part);
  const key = normalize(LIGHTS.key);
  const rim = normalize(LIGHTS.rim);
  const toScreen = (world: Vec3): [number, number] => {
    const ndc = project(viewProjection, world);
    return [(ndc[0] * 0.5 + 0.5) * STILL_BOX.width, (0.5 - ndc[1] * 0.5) * STILL_BOX.height];
  };
  const join = (points: [number, number][]) => points.map(([x, y]) => `${fix(x)},${fix(y)}`).join(' ');

  const shapes: StillShape[] = [];
  for (const part of parts) {
    const [w, h, d] = part.size;
    const matrix = multiply(turn, partMatrix(part));
    const segments = part.radius > 0.03 ? 3 : part.radius > 0.01 ? 2 : 1;
    const { points, normals } = profile(w, h, part.radius, segments);
    const count = points.length;

    const face = (corners: Vec3[], normal: Vec3, material: Material) => {
      const world = corners.map((p) => transformPoint(matrix, p));
      const n = transformDir(matrix, normal);
      const center = world.reduce<Vec3>((sum, p) => [sum[0] + p[0] / world.length, sum[1] + p[1] / world.length, sum[2] + p[2] / world.length], [0, 0, 0]);
      if (dot(n, sub(eye, center)) <= 0) return;
      const flat = world.map(toScreen);
      // Bir pikselden küçük yüzler çizilmez.
      let area = 0;
      flat.forEach(([x, y], i) => {
        const [nx, ny] = flat[(i + 1) % flat.length];
        area += x * ny - nx * y;
      });
      if (Math.abs(area) < 1.2) return;
      const lit = clamp(dot(n, key) * 0.5 + 0.5, 0, 1) ** 2;
      const edge = clamp(dot(n, rim) * 0.6 + 0.4, 0, 1) ** 2;
      shapes.push({ k: 'face', points: join(flat), material, shade: Math.round(clamp(0.08 + 0.66 * lit + 0.3 * edge, 0, 1) * 100) });
    };

    face(points.map(([x, y]): Vec3 => [x, y, -d / 2]).reverse(), [0, 0, -1], part.material);
    for (let i = 0; i < count; i++) {
      const j = (i + 1) % count;
      const [ax, ay] = points[i];
      const [bx, by] = points[j];
      face(
        [[ax, ay, d / 2], [ax, ay, -d / 2], [bx, by, -d / 2], [bx, by, d / 2]],
        normalize([normals[i][0] + normals[j][0], normals[i][1] + normals[j][1], 0]),
        part.material,
      );
    }
    face(points.map(([x, y]): Vec3 => [x, y, d / 2]), [0, 0, 1], part.front ?? part.material);

    // Dokulu ön yüz: ekran öğeleri yüzeyin üstüne izdüşürülür.
    if (!part.region) continue;
    if (dot(transformDir(matrix, [0, 0, 1]), sub(eye, transformPoint(matrix, [0, 0, d / 2]))) <= 0) continue;
    const region = model.atlas.regions[part.region];
    if (!region || !faces[part.region]) continue;
    const capW = w - 2 * part.bevel;
    const capH = h - 2 * part.bevel;
    const at = (x: number, y: number) => toScreen(transformPoint(matrix, [(x / region.w - 0.5) * capW, (0.5 - y / region.h) * capH, d / 2]));
    for (const item of faces[part.region].items) {
      if (item.fine || item.k === 'line') continue;
      const [ox, oy] = at(item.x, item.y);
      const [ux, uy] = at(item.x + 10, item.y);
      const [vx, vy] = at(item.x, item.y + 10);
      const a = (ux - ox) / 10;
      const b = (uy - oy) / 10;
      const c = (vx - ox) / 10;
      const e = (vy - oy) / 10;
      const unit = (Math.hypot(a, b) + Math.hypot(c, e)) / 2;
      if (item.k === 'rect') {
        if (item.w >= region.w) continue;
        const rect = (inset: number, tone: Tone) => {
          const r = Math.max(0, Math.min(item.r ?? 0, item.w / 2, item.h / 2) - inset) * 0.96;
          const x0 = item.x + inset + r;
          const y0 = item.y + inset + r;
          const x1 = item.x + item.w - inset - r;
          const y1 = item.y + item.h - inset - r;
          shapes.push({ k: 'poly', points: join([at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1)]), tone, alpha: item.alpha, round: +(2 * r * unit).toFixed(2) });
        };
        if (item.stroke) rect(-2, item.stroke);
        rect(item.stroke ? 2 : 0, item.fill);
      } else if (item.k === 'dot') {
        shapes.push({ k: 'dot', cx: +fix(ox), cy: +fix(oy), r: +(item.r * unit).toFixed(2), tone: item.fill, alpha: item.alpha });
      } else if (item.k === 'mark') {
        const s = item.size / 40;
        shapes.push({ k: 'mark', matrix: [a * s, b * s, c * s, e * s].map((n) => fix(n, 4)).concat(fix(ox), fix(oy)).join(' '), tone: item.fill, eye: item.eye });
      } else {
        shapes.push({
          k: 'text',
          matrix: [a, b, c, e].map((n) => fix(n, 4)).concat(fix(ox), fix(oy)).join(' '),
          text: item.text,
          size: item.size,
          weight: item.weight ?? 400,
          anchor: item.align === 'center' ? 'middle' : item.align === 'right' ? 'end' : 'start',
          tone: item.fill,
        });
      }
    }
  }

  // Zemindeki gölge lekesi: taban izdüşümünün ekrandaki elipsi.
  const ground = (x: number, z: number) => toScreen(transformPoint(turn, [x, 0, z]));
  const [cx, cy] = toScreen([LIGHTS.shadowShift[0] / 2, 0, LIGHTS.shadowShift[1] / 2]);
  const reach = 1.25;
  const shadow = {
    cx: +fix(cx),
    cy: +fix(cy),
    rx: +fix((Math.abs(ground(footprint.halfWidth, 0)[0] - ground(-footprint.halfWidth, 0)[0]) / 2) * reach + 8),
    ry: +fix((Math.abs(ground(0, footprint.halfDepth)[1] - ground(0, -footprint.halfDepth)[1]) / 2) * reach + 3),
  };
  return { shapes, shadow, box: STILL_BOX };
}
