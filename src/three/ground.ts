import * as THREE from 'three';

const SIZE = 60;
const CELLS = 5;
export const GROUND_Y = -1.42;

/** Рівна земля з плямами, що біжить під твариною зі швидкістю польоту */
export function createGround() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 640;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#dfe5dc';
  ctx.fillRect(0, 0, 640, 640);
  // нерівні плями кількох розмірів без ліній; кожна повторюється на краях, щоб текстура стикувалась
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const palette = ['rgba(96,112,92,0.22)', 'rgba(150,160,130,0.28)', 'rgba(110,120,135,0.2)', 'rgba(190,196,180,0.35)'];
  for (let i = 0; i < 700; i++) {
    const big = i < 60;
    const rx = big ? 14 + random() * 30 : 2 + random() * 7;
    const ry = rx * (0.5 + random() * 0.5);
    const x = random() * 640, y = random() * 640, rot = random() * 3;
    ctx.fillStyle = palette[Math.floor(random() * palette.length)];
    for (const dx of [-640, 0, 640]) for (const dy of [-640, 0, 640]) {
      ctx.beginPath();
      ctx.ellipse(x + dx, y + dy, rx, ry, rot, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  const geometry = new THREE.PlaneGeometry(SIZE, SIZE);
  geometry.rotateX(-Math.PI / 2);
  const material = new THREE.MeshBasicMaterial({ map: texture });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.y = GROUND_Y;

  return {
    mesh,
    /** cell — сторона клітинки в одиницях сцени; (x, z) — пройдений шлях */
    update(cell: number, x: number, z: number) {
      const tile = cell * CELLS;
      texture.repeat.set(SIZE / tile, SIZE / tile);
      // центр площини (під твариною) відповідає точці (x, z) на землі
      texture.offset.set(((x - SIZE / 2) / tile) % 1, (-(z + SIZE / 2) / tile) % 1);
    },
    dispose() {
      texture.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}
