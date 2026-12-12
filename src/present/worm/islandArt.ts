import * as THREE from 'three';
import home from '../../assets/ui/island_home.webp?inline';
import wardrobe from '../../assets/ui/island_wardrobe.webp?inline';
import win from '../../assets/ui/island_win.webp?inline';
import map from '../../assets/ui/island_map.webp?inline';
import dock from '../../assets/ui/island_dock.webp?inline';
import ice from '../../assets/ui/island_ice.webp?inline';
import crown from '../../assets/ui/island_crown.webp?inline';
import type { Platform } from '../../platform/index';

import logo from '../../assets/ui/island_logo.webp?inline';

export let islandLogo: CanvasImageSource | null = null;
const sources = { home, wardrobe, win, map, dock, ice, crown };
const chapters = ['map', 'dock', 'ice', 'crown'] as const;
const fallback = new THREE.Color(0x65cde2);
type Plate = keyof typeof sources;
let chapter = 0;
let platform: Platform;
let pending: Plate | undefined;
const cache = new Map<Plate, THREE.Texture>();

export function setIslandChapter(index: number) {
  chapter = Math.min(chapters.length - 1, Math.max(0, index));
}

export function initIslandArt(p: Platform) {
  platform = p;
  request('home');
  p.loadImage(logo)
    .then((im) => {
      islandLogo = im;
    })
    .catch(() => {});
}

// Only keep the active plate and its predecessor in GPU memory. The stage calls
// islandBackdrop every frame, so a late decode cannot overwrite a newer scene.
function request(key: Plate) {
  if (pending || cache.has(key)) return;
  pending = key;
  platform
    .loadImage(sources[key])
    .then((im) => {
      const texture = new THREE.Texture(im as HTMLImageElement);
      texture.userData.displayBackdrop = true;
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.minFilter = THREE.LinearFilter;
      texture.generateMipmaps = false;
      texture.needsUpdate = true;
      cache.set(key, texture);
      if (cache.size > 2) {
        const oldest = cache.keys().next().value!;
        cache.get(oldest)?.dispose();
        cache.delete(oldest);
      }
    })
    .catch(() => {
      failed.add(key);
    })
    .finally(() => {
      pending = undefined;
    });
}
const failed = new Set<Plate>();
export function islandBackdrop(scene: THREE.Scene, page: 'home' | 'wardrobe' | 'win' | 'map') {
  const key = page === 'map' ? chapters[chapter] : page;
  const tex = cache.get(key);
  if (tex) {
    if (scene.background !== tex) {
      cache.delete(key);
      cache.set(key, tex);
      scene.background = tex;
    }
  } else {
    if (!failed.has(key)) request(key);
    scene.background = fallback;
  }
}
