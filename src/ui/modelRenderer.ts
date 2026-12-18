import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

/** One visible slot, fixed camera, capped resolution/FPS. No off-screen render loop. */
export function createModelRenderer(host: HTMLElement, url: string, ready: () => void, failed: () => void, interactive = false, rotationY = Math.PI, motionEnabled = true) {
  let stopped = false, visible = true, lastFrame = 0, frame = 0;
  let model: THREE.Object3D | undefined, mixer: THREE.AnimationMixer | undefined;
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true, powerPreference: "low-power" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.setAttribute("aria-hidden", "true");
  host.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.01, 1000);
  scene.add(new THREE.AmbientLight(0xffffff, 2.1));
  const key = new THREE.DirectionalLight(0xfff1da, 2.5); key.position.set(-3, 6, 7); scene.add(key);
  const fill = new THREE.DirectionalLight(0xc0e7df, 1.2); fill.position.set(3, 3, -4); scene.add(fill);
  const root = new THREE.Group(); scene.add(root);
  const centered = new THREE.Group(); root.add(centered);
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  const size = new THREE.Vector3(1, 2, 1), center = new THREE.Vector3();
  const resize = () => {
    if (stopped) return;
    const width = Math.max(1, host.clientWidth), height = Math.max(1, host.clientHeight);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    const halfFov = THREE.MathUtils.degToRad(camera.fov / 2);
    const distance = Math.max(size.y / (2 * Math.tan(halfFov)), size.x / (2 * Math.tan(halfFov) * camera.aspect));
    camera.position.set(0, size.y * 0.50, distance * 1.16 + size.z / 2);
    camera.near = Math.max(.001, distance / 100); camera.far = distance * 20 + size.z * 4;
    camera.lookAt(0, size.y * .50, 0); camera.updateProjectionMatrix();
    renderer.render(scene, camera);
  };
  const disposeModel = (object: THREE.Object3D) => {
    const textures = new Set<THREE.Texture>(), materials = new Set<THREE.Material>(), geometries = new Set<THREE.BufferGeometry>();
    object.traverse(child => {
      if (!(child instanceof THREE.Mesh)) return;
      geometries.add(child.geometry);
      for (const material of Array.isArray(child.material) ? child.material : [child.material]) {
        materials.add(material);
        for (const value of Object.values(material)) if (value instanceof THREE.Texture) textures.add(value);
      }
      if (child instanceof THREE.SkinnedMesh) child.skeleton.dispose();
    });
    geometries.forEach(g => g.dispose()); materials.forEach(m => m.dispose());
    textures.forEach(t => { const bitmap = t.source?.data; if (typeof ImageBitmap !== "undefined" && bitmap instanceof ImageBitmap) bitmap.close(); t.dispose(); });
  };
  const animate = (time: number) => {
    if (stopped) return;
    frame = requestAnimationFrame(animate);
    if (!visible || document.hidden || time - lastFrame < 1000 / 30) return;
    const delta = Math.min((time - lastFrame) / 1000, .06); lastFrame = time;
    if (!reduced.matches && motionEnabled) mixer?.update(delta);
    if (!reduced.matches && motionEnabled) renderer.render(scene, camera);
  };
  const observer = new ResizeObserver(resize); observer.observe(host);
  const intersection = new IntersectionObserver(([entry]) => { visible = !!entry?.isIntersecting; }); intersection.observe(host);
  let pointer: number | null = null, previousX = 0;
  const down = (e: PointerEvent) => { if (!interactive) return; pointer = e.pointerId; previousX = e.clientX; host.setPointerCapture(pointer); };
  const move = (e: PointerEvent) => { if (pointer !== e.pointerId) return; root.rotation.y += (e.clientX - previousX) * .012; previousX = e.clientX; renderer.render(scene, camera); };
  const up = () => { pointer = null; };
  const lost = (e: Event) => { e.preventDefault(); failed(); };
  host.addEventListener("pointerdown", down); host.addEventListener("pointermove", move); host.addEventListener("pointerup", up); host.addEventListener("pointercancel", up);
  renderer.domElement.addEventListener("webglcontextlost", lost);
  new GLTFLoader().loadAsync(url).then(gltf => {
    if (stopped) { disposeModel(gltf.scene); return; }
    model = gltf.scene; model.rotation.y = rotationY; centered.add(model);
    model.traverse(child => {
      if (child instanceof THREE.Mesh) for (const material of Array.isArray(child.material) ? child.material : [child.material]) material.side = THREE.DoubleSide;
    });
    // Gardener's published source needs the same rig attachment correction as
    // the official viewer. Restrict it to this exact model and named mesh.
    if (url.endsWith('/survivor-01.glb')) model.traverse(child => {
      if (child instanceof THREE.SkinnedMesh && child.name === 'polySurface102') {
        const indices = child.geometry.getAttribute('skinIndex');
        if (indices && child.skeleton.bones.length > 9) {
          for (let i = 0; i < indices.count; i++) indices.setX(i, 9);
          indices.needsUpdate = true;
        }
      }
    });
    mixer = new THREE.AnimationMixer(model);
    if (gltf.animations[0]) mixer.clipAction(gltf.animations[0]).play();
    mixer.update(0);
    model.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(model);
    bounds.getSize(size); bounds.getCenter(center);
    if (![size.x, size.y, size.z].every(Number.isFinite) || size.y <= 0) throw new Error("Invalid model bounds");
    // Move the wrapper, not animated nodes: animation cannot overwrite framing.
    centered.position.set(-center.x, -bounds.min.y, -center.z);
    resize(); ready(); frame = requestAnimationFrame(animate);
  }).catch(() => { if (!stopped) failed(); });
  resize();
  return () => {
    stopped = true; cancelAnimationFrame(frame); observer.disconnect(); intersection.disconnect();
    host.removeEventListener("pointerdown", down); host.removeEventListener("pointermove", move); host.removeEventListener("pointerup", up); host.removeEventListener("pointercancel", up);
    renderer.domElement.removeEventListener("webglcontextlost", lost);
    mixer?.stopAllAction(); if (model) { mixer?.uncacheRoot(model); disposeModel(model); }
    renderer.dispose(); renderer.forceContextLoss(); renderer.domElement.remove();
  };
}
