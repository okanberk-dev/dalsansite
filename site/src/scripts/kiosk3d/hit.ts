// Tıklama isabet testi: işaretçiden geçen bakış ışını modelin tıklanabilir ön yüzleriyle (ekran, kart okuyucu,
// fiş, çekmece) kesiştirilir. Dokulu yüzde sonuç atlas bölgesinin piksel koordinatına çevrilir; oradan ui.ts'teki
// dokunma bölgelerine bakılır. Işın önce modelin dönüşü geri alınarak model uzayına taşınır: gövdelerin
// dönüşümleri (partMatrix) ve hareketli gövdelerin o anki duruşu (Pose) o uzaydadır.
import { type Vec3, cross, dot, multiply, normalize, rotationY, sub, transformDir, transformPoint } from './math';
import { type Model, partMatrix } from './model';
import type { Pose } from './renderer';

export interface Picked {
  /** Yüzün adı: Part.hit ya da atlas bölgesi. */
  name: string;
  /** Yüz üzerindeki yer: dokulu yüzde bölge pikseli, değilse 0-1. */
  x: number;
  y: number;
}

/**
 * `ndc`: işaretçinin tuval üzerindeki yeri (-1…1, y yukarı). En yakın tıklanabilir yüzü döndürür; arkası dönük
 * yüz ve yuvanın içinde kalan fiş parçası sayılmaz.
 */
export function pick(
  model: Model,
  view: { yaw: number; elevation: number; aspect: number },
  ndc: [number, number],
  poses: Record<string, Pose> = {},
): Picked | null {
  const { camera } = model;
  const eye: Vec3 = [
    camera.target[0],
    camera.target[1] + Math.sin(view.elevation) * camera.distance,
    camera.target[2] + Math.cos(view.elevation) * camera.distance,
  ];
  const forward = normalize(sub(camera.target, eye));
  const right = normalize(cross(forward, [0, 1, 0]));
  const up = cross(right, forward);
  const reach = Math.tan(camera.fov / 2);
  const kx = ndc[0] * reach * view.aspect;
  const ky = ndc[1] * reach;
  const back = rotationY(-view.yaw);
  const origin = transformPoint(back, eye);
  const dir = transformDir(back, normalize([
    forward[0] + right[0] * kx + up[0] * ky,
    forward[1] + right[1] * kx + up[1] * ky,
    forward[2] + right[2] * kx + up[2] * ky,
  ]));

  let best: Picked | null = null;
  let nearest = Infinity;
  for (const part of model.parts) {
    const name = part.hit ?? part.region;
    if (!name) continue;
    const pose = part.dyn ? poses[part.dyn] : undefined;
    if (pose?.hidden || (pose?.alpha !== undefined && pose.alpha < 0.5)) continue;
    const matrix = pose?.matrix ? multiply(pose.matrix, partMatrix(part)) : partMatrix(part);
    const [w, h, d] = part.size;
    const normal = transformDir(matrix, [0, 0, 1]);
    const facing = dot(dir, normal);
    if (facing >= -0.02) continue;
    const center = transformPoint(matrix, [0, 0, d / 2]);
    const t = dot(sub(center, origin), normal) / facing;
    if (t <= 0 || t >= nearest) continue;
    const point: Vec3 = [origin[0] + dir[0] * t, origin[1] + dir[1] * t, origin[2] + dir[2] * t];
    if (pose?.clip && dot(point, [pose.clip[0], pose.clip[1], pose.clip[2]]) + pose.clip[3] < 0) continue;
    const offset = sub(point, center);
    const x = dot(offset, transformDir(matrix, [1, 0, 0]));
    const y = dot(offset, transformDir(matrix, [0, 1, 0]));
    const pad = part.pad ?? 0;
    if (Math.abs(x) > w / 2 + pad || Math.abs(y) > h / 2 + pad) continue;
    const u = Math.min(1, Math.max(0, x / (w - 2 * part.bevel) + 0.5));
    const v = Math.min(1, Math.max(0, 0.5 - y / (h - 2 * part.bevel)));
    const region = part.region ? model.atlas.regions[part.region] : null;
    nearest = t;
    best = { name, x: region ? u * region.w : u, y: region ? v * region.h : v };
  }
  return best;
}
