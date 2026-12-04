// Model gövdelerini üçgenlere çevirir: her köşe için konum (3), normal (3), doku koordinatı (2), malzeme (1).
// Pah şeridinde normaller yan yüzden ön yüze yumuşak geçer; tek şerit yuvarlatılmış kenar gibi ışık alır.
// Durağan gövdeler tamponun başında tek aralıkta durur; hareketli gövdeler (Part.dyn) adlarına göre ayrı
// aralıklara dizilir ki çizici her birine kendi dönüşümünü verebilsin.
import { type Vec3, transformDir, transformPoint } from './math';
import { MATERIALS, type Material, type Model, type Part, partMatrix, profile } from './model';
import type { Atlas } from './ui';

export const STRIDE = 9;
const SEGMENTS = 6;

interface Ring {
  points: Vec3[];
  normals: Vec3[];
}

function ring(width: number, height: number, radius: number, z: number, facing: Vec3 | null): Ring {
  const { points, normals } = profile(width, height, radius, SEGMENTS);
  return {
    points: points.map(([x, y]): Vec3 => [x, y, z]),
    normals: normals.map(([x, y]): Vec3 => facing ?? [x, y, 0]),
  };
}

function buildPart(part: Part, atlas: Atlas, out: number[]) {
  const [w, h, d] = part.size;
  const b = Math.min(part.bevel, w / 2, h / 2, d / 2);
  const matrix = partMatrix(part);
  const capW = w - 2 * b;
  const capH = h - 2 * b;
  const region = part.region ? atlas.regions[part.region] : null;

  const push = (p: Vec3, n: Vec3, material: Material) => {
    const wp = transformPoint(matrix, p);
    const wn = transformDir(matrix, n);
    let u = 0;
    let v = 0;
    if (region) {
      u = (region.x + (p[0] / capW + 0.5) * region.w) / atlas.width;
      v = (region.y + (0.5 - p[1] / capH) * region.h) / atlas.height;
    }
    out.push(wp[0], wp[1], wp[2], wn[0], wn[1], wn[2], u, v, MATERIALS.indexOf(material));
  };
  // İki halka arasındaki şerit (f önde, g arkada): dışa bakan üçgenler.
  const strip = (f: Ring, g: Ring, material: Material) => {
    const count = f.points.length;
    for (let i = 0; i < count; i++) {
      const j = (i + 1) % count;
      push(f.points[i], f.normals[i], material);
      push(g.points[i], g.normals[i], material);
      push(g.points[j], g.normals[j], material);
      push(f.points[i], f.normals[i], material);
      push(g.points[j], g.normals[j], material);
      push(f.points[j], f.normals[j], material);
    }
  };
  const cap = (r: Ring, z: number, sign: 1 | -1, material: Material) => {
    const n: Vec3 = [0, 0, sign];
    const count = r.points.length;
    for (let i = 0; i < count; i++) {
      const j = (i + 1) % count;
      push([0, 0, z], n, material);
      push(r.points[sign > 0 ? i : j], n, material);
      push(r.points[sign > 0 ? j : i], n, material);
    }
  };

  const frontInner = ring(capW, capH, part.radius - b, d / 2, [0, 0, 1]);
  const frontOuter = ring(w, h, part.radius, d / 2 - b, null);
  const backOuter = ring(w, h, part.radius, -d / 2 + b, null);
  const backInner = ring(capW, capH, part.radius - b, -d / 2, [0, 0, -1]);
  cap(frontInner, d / 2, 1, part.front ?? part.material);
  strip(frontInner, frontOuter, part.material);
  strip(frontOuter, backOuter, part.material);
  strip(backOuter, backInner, part.material);
  cap(backInner, -d / 2, -1, part.material);
}

export interface Mesh {
  data: Float32Array;
  /** Durağan gövdelerin köşe sayısı (tamponun başı). */
  fixed: number;
  /** Hareketli gövdelerin aralıkları: ad → [ilk köşe, köşe sayısı]. */
  moving: Record<string, [number, number]>;
}

export function buildMesh(model: Model): Mesh {
  const out: number[] = [];
  for (const part of model.parts) if (!part.dyn) buildPart(part, model.atlas, out);
  const fixed = out.length / STRIDE;
  const moving: Mesh['moving'] = {};
  for (const name of new Set(model.parts.map((part) => part.dyn))) {
    if (!name) continue;
    const start = out.length / STRIDE;
    for (const part of model.parts) if (part.dyn === name) buildPart(part, model.atlas, out);
    moving[name] = [start, out.length / STRIDE - start];
  }
  return { data: new Float32Array(out), fixed, moving };
}
