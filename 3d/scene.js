// three.js scenes for the 3D version of the homepage.
//
// - Hero: the portrait as an art-deco medallion (gold rims, a slowly turning
//   sunburst) surrounded by floating low-poly shapes. It leans toward the
//   pointer and turns a little as the hero scrolls away.
// - Contact band: a few floating shapes in the margins.
//
// The scenes sit behind the regular page content, so all text, links and the
// form stay plain HTML. If WebGL isn't available, nothing here runs and the
// page looks like the classic site. With "reduce motion" set, the scenes are
// drawn once and stay still.

import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const root = document.documentElement;
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const coarsePointer = window.matchMedia('(pointer: coarse)').matches;

const PALETTE = {
  cream: 0xF5EFE0,
  sand: 0xD9CDBE,
  gold: 0xC99A2E,
  goldLight: 0xD9AE4A,
  forestLine: 0x2A5142,
  forestDeep: 0x17533F,
};

const FOV = 35;
const CAMERA_Z = 12;

function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
  } catch (e) {
    return false;
  }
}

function isDark() {
  return root.getAttribute('data-theme') === 'dark';
}

// A seeded random so the layout doesn't jump around on every resize.
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Shared materials, recolored when the theme changes.
const materials = {
  gold: new THREE.MeshStandardMaterial({ color: PALETTE.gold, metalness: 0.85, roughness: 0.28, flatShading: true }),
  cream: new THREE.MeshStandardMaterial({ color: PALETTE.cream, metalness: 0.05, roughness: 0.55, flatShading: true }),
  forest: new THREE.MeshStandardMaterial({ color: PALETTE.forestLine, metalness: 0.2, roughness: 0.5, flatShading: true }),
  ring: new THREE.MeshStandardMaterial({ color: PALETTE.gold, metalness: 0.9, roughness: 0.22 }),
  ringOuter: new THREE.MeshStandardMaterial({ color: PALETTE.forestDeep, metalness: 0.4, roughness: 0.4 }),
  ray: new THREE.MeshBasicMaterial({ color: PALETTE.gold, transparent: true, opacity: 0.22, depthWrite: false }),
};

function applyThemeToMaterials() {
  const dark = isDark();
  materials.cream.color.setHex(dark ? PALETTE.sand : PALETTE.cream);
  materials.ray.opacity = dark ? 0.3 : 0.22;
  materials.gold.color.setHex(dark ? PALETTE.goldLight : PALETTE.gold);
}

const geometries = [
  new THREE.OctahedronGeometry(0.42),
  new THREE.IcosahedronGeometry(0.4, 0),
  new THREE.TetrahedronGeometry(0.42),
  new THREE.TorusGeometry(0.32, 0.09, 8, 28),
  new THREE.DodecahedronGeometry(0.36, 0),
];
const floaterMaterials = [materials.gold, materials.cream, materials.gold, materials.forest];

class Scene {
  constructor(host, el, options) {
    this.host = host;
    this.el = el;
    this.options = options;
    this.visible = true;
    this.pointer = new THREE.Vector2(0, 0);
    this.pointerTarget = new THREE.Vector2(0, 0);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, coarsePointer ? 1.5 : 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    el.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100);
    this.camera.position.set(0, 0, CAMERA_Z);

    const key = new THREE.DirectionalLight(0xfff4dc, 1.6);
    key.position.set(-4, 6, 8);
    this.scene.add(key, new THREE.AmbientLight(0xffffff, 0.35));

    this.floaters = new THREE.Group();
    this.scene.add(this.floaters);
    if (options.medallion) this.buildMedallion();

    this.layout();
  }

  // Half the visible width and height of the view at a given depth.
  viewHalf(z) {
    const h = Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * (CAMERA_Z - z);
    return { w: h * this.camera.aspect, h };
  }

  // Converts a point in the host's pixel space to world space at depth z.
  toWorld(px, py, z) {
    const half = this.viewHalf(z);
    return new THREE.Vector3(
      (px / this.width - 0.5) * 2 * half.w,
      -(py / this.height - 0.5) * 2 * half.h,
      z
    );
  }

  // Rectangles (in host pixels) that floating shapes should keep clear of.
  keepClear() {
    const hostRect = this.host.getBoundingClientRect();
    return this.options.avoid
      .flatMap((sel) => Array.from(this.host.querySelectorAll(sel)))
      .map((node) => {
        const r = node.getBoundingClientRect();
        return { x0: r.left - hostRect.left, y0: r.top - hostRect.top, x1: r.right - hostRect.left, y1: r.bottom - hostRect.top };
      })
      .filter((r) => r.x1 > r.x0 && r.y1 > r.y0);
  }

  buildMedallion() {
    const loader = new THREE.TextureLoader();
    const tex = loader.load(this.options.portrait, () => {
      root.classList.add('has-3d');
      this.requestRender();
    });
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;

    const m = new THREE.Group();
    // Faces the pointer; the rings and sunburst hang off it.
    this.medallion = m;

    const face = new THREE.Mesh(
      new THREE.CircleGeometry(1, 96),
      new THREE.MeshBasicMaterial({ map: tex, toneMapped: false })
    );
    face.position.z = 0.02;
    m.add(face);

    const back = new THREE.Mesh(new THREE.CylinderGeometry(1.02, 1.02, 0.12, 96), materials.forest);
    back.rotation.x = Math.PI / 2;
    back.position.z = -0.05;
    m.add(back);

    const rim = new THREE.Mesh(new THREE.TorusGeometry(1.02, 0.035, 16, 128), materials.ring);
    rim.position.z = 0.02;
    m.add(rim);

    // The two thin rings from the classic portrait, now turning like a gyroscope.
    this.ringA = new THREE.Mesh(new THREE.TorusGeometry(1.14, 0.012, 8, 160), materials.ring);
    this.ringB = new THREE.Mesh(new THREE.TorusGeometry(1.26, 0.012, 8, 160), materials.ringOuter);
    m.add(this.ringA, this.ringB);

    // Art-deco sunburst behind the portrait.
    this.rays = new THREE.Group();
    const rayCount = 36;
    for (let i = 0; i < rayCount; i++) {
      const long = i % 2 === 0;
      const len = long ? 0.45 : 0.25;
      const ray = new THREE.Mesh(new THREE.PlaneGeometry(long ? 0.035 : 0.022, len), materials.ray);
      const a = (i / rayCount) * Math.PI * 2;
      const r = 1.34 + len / 2;
      ray.position.set(Math.cos(a) * r, Math.sin(a) * r, -0.15);
      ray.rotation.z = a - Math.PI / 2;
      this.rays.add(ray);
    }
    m.add(this.rays);

    this.scene.add(m);
  }

  placeFloaters() {
    this.floaters.clear();
    const rand = rng(this.options.seed);
    const clear = this.keepClear();
    const pad = 28;
    const small = this.width < 700;
    const want = Math.round(this.options.count * (small ? 0.55 : 1));

    let placed = 0;
    for (let tries = 0; placed < want && tries < want * 40; tries++) {
      const px = rand() * this.width;
      const py = rand() * this.height;
      const blocked = clear.some((r) => px > r.x0 - pad && px < r.x1 + pad && py > r.y0 - pad && py < r.y1 + pad);
      if (blocked) continue;

      const z = -4 + rand() * 4.5;
      const mesh = new THREE.Mesh(
        geometries[Math.floor(rand() * geometries.length)],
        floaterMaterials[Math.floor(rand() * floaterMaterials.length)]
      );
      const base = this.toWorld(px, py, z);
      mesh.position.copy(base);
      mesh.scale.setScalar((small ? 0.7 : 1) * (0.6 + rand() * 0.7));
      mesh.rotation.set(rand() * 6.28, rand() * 6.28, rand() * 6.28);
      mesh.userData = {
        base,
        spin: new THREE.Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).multiplyScalar(0.6),
        bob: 0.12 + rand() * 0.18,
        phase: rand() * 6.28,
        speed: 0.4 + rand() * 0.5,
      };
      this.floaters.add(mesh);
      placed++;
    }
  }

  layout() {
    this.width = this.host.clientWidth;
    this.height = this.host.clientHeight;
    if (!this.width || !this.height) return;
    this.renderer.setSize(this.width, this.height, false);
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();

    if (this.medallion) {
      // Sit the medallion exactly where the flat portrait is in the layout.
      const anchor = this.host.querySelector(this.options.medallion);
      const hostRect = this.host.getBoundingClientRect();
      const r = anchor.getBoundingClientRect();
      const cx = r.left - hostRect.left + r.width / 2;
      const cy = r.top - hostRect.top + r.height / 2;
      this.medallion.position.copy(this.toWorld(cx, cy, 0));
      const unitsPerPx = (this.viewHalf(0).h * 2) / this.height;
      this.medallion.scale.setScalar((r.width / 2) * unitsPerPx);
    }

    this.placeFloaters();
    this.requestRender();
  }

  setPointer(clientX, clientY) {
    const r = this.host.getBoundingClientRect();
    this.pointerTarget.set(((clientX - r.left) / r.width) * 2 - 1, -(((clientY - r.top) / r.height) * 2 - 1));
  }

  update(t, dt) {
    const still = reduceMotion.matches;
    const ease = still ? 1 : 1 - Math.exp(-dt * 4);
    this.pointer.lerp(still ? new THREE.Vector2() : this.pointerTarget, ease);

    // Gentle parallax.
    this.camera.position.x = this.pointer.x * 0.35;
    this.camera.position.y = this.pointer.y * 0.25;
    this.camera.lookAt(0, 0, 0);

    const time = still ? 0 : t;

    this.floaters.children.forEach((f) => {
      const d = f.userData;
      f.position.y = d.base.y + Math.sin(time * d.speed + d.phase) * d.bob;
      if (!still) {
        f.rotation.x += d.spin.x * dt;
        f.rotation.y += d.spin.y * dt;
        f.rotation.z += d.spin.z * dt;
      }
    });

    if (this.medallion) {
      // How far the hero has scrolled out of view, 0 to 1.
      const r = this.host.getBoundingClientRect();
      const scrolled = still ? 0 : THREE.MathUtils.clamp(-r.top / r.height, 0, 1);
      this.medallion.rotation.y = this.pointer.x * 0.3 + scrolled * 0.9;
      this.medallion.rotation.x = -this.pointer.y * 0.25 + scrolled * 0.2;
      this.ringA.rotation.set(Math.sin(time * 0.5) * 0.5, time * 0.35, 0);
      this.ringB.rotation.set(time * 0.25, Math.cos(time * 0.4) * 0.45, 0);
      this.rays.rotation.z = time * 0.06;
    }
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }

  requestRender() {
    // Still mode draws on demand; the animation loop handles everything else.
    if (reduceMotion.matches || !this.visible) {
      this.update(0, 0);
      this.render();
    }
  }
}

function start() {
  if (!webglAvailable()) return;

  applyThemeToMaterials();

  const configs = {
    hero: {
      medallion: '.hero-photo .portrait',
      portrait: '../assets/portrait.jpg',
      avoid: ['.hero-copy', '.hero-photo .portrait'],
      count: 22,
      seed: 4,
    },
    contact: {
      avoid: ['.section-head', '.contact-info', '.contact-form'],
      count: 12,
      seed: 417,
    },
  };

  const scenes = [];
  document.querySelectorAll('[data-scene]').forEach((el) => {
    const options = configs[el.dataset.scene];
    if (!options) return;
    try {
      scenes.push(new Scene(el.parentElement, el, options));
    } catch (e) {
      // A failed WebGL context just leaves the classic look in place.
    }
  });
  if (!scenes.length) return;

  // Only animate scenes that are on screen.
  const io = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      const s = scenes.find((x) => x.host === entry.target);
      if (s) s.visible = entry.isIntersecting;
    });
  });
  scenes.forEach((s) => io.observe(s.host));

  // Relayout when sizes change (window resize, fonts loading, text wrapping).
  let resizeQueued = false;
  const ro = new ResizeObserver(() => {
    if (resizeQueued) return;
    resizeQueued = true;
    requestAnimationFrame(() => {
      resizeQueued = false;
      scenes.forEach((s) => s.layout());
    });
  });
  scenes.forEach((s) => ro.observe(s.host));
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => scenes.forEach((s) => s.layout()));

  // Pointer parallax (mouse and pen only; touch scrolling shouldn't tilt things).
  window.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    scenes.forEach((s) => s.setPointer(e.clientX, e.clientY));
  }, { passive: true });
  document.addEventListener('pointerleave', () => scenes.forEach((s) => s.pointerTarget.set(0, 0)));

  // Follow the theme toggle.
  new MutationObserver(() => {
    applyThemeToMaterials();
    scenes.forEach((s) => s.requestRender());
  }).observe(root, { attributes: true, attributeFilter: ['data-theme'] });

  const clock = new THREE.Clock();
  let raf = 0;
  function loop() {
    raf = requestAnimationFrame(loop);
    const dt = Math.min(clock.getDelta(), 0.05);
    const t = clock.elapsedTime;
    scenes.forEach((s) => {
      if (!s.visible) return;
      s.update(t, dt);
      s.render();
    });
  }

  function setMotion() {
    cancelAnimationFrame(raf);
    if (reduceMotion.matches) {
      scenes.forEach((s) => s.requestRender());
    } else {
      clock.getDelta();
      loop();
    }
  }
  if (reduceMotion.addEventListener) reduceMotion.addEventListener('change', setMotion);
  setMotion();
}

start();
