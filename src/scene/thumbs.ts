import * as THREE from "three";
import { ARSENAL } from "@/data/arsenal";
import { weaponGeometry } from "@/entities/weaponMeshes";
import { paint } from "@/entities/kit";

const W = 256;
const H = 112;

/** Renders each weapon model to a small transparent PNG for the UI. */
export function* renderThumbs(renderer: THREE.WebGLRenderer): Generator<[string, string]> {
  const scene = new THREE.Scene();
  const key = new THREE.DirectionalLight(0xfff0d8, 4.2);
  key.position.set(-3, 6, 4);
  const rim = new THREE.DirectionalLight(0x9fc0d8, 2);
  rim.position.set(4, 2, -5);
  scene.add(key, rim, new THREE.HemisphereLight(0xdfe6ea, 0x4a4238, 1.6));
  const cam = new THREE.OrthographicCamera();
  const rt = new THREE.WebGLRenderTarget(W, H, { samples: 4 });
  const px = new Uint8Array(W * H * 4);
  const cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const g = cv.getContext("2d")!;
  const clear = new THREE.Color();

  for (const w of ARSENAL) {
    const geo = weaponGeometry(w);
    const root = new THREE.Group();
    root.add(new THREE.Mesh(geo.main, paint));
    if (geo.booster) root.add(new THREE.Mesh(geo.booster, paint));
    scene.add(root);
    // Fit the three-quarter view to the model bounds.
    cam.position.set(w.category === "drone" ? 9 : 14, w.category === "drone" ? 12 : 5, 9);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld();
    const box = new THREE.Box3();
    const v = new THREE.Vector3();
    root.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const p = o.geometry.getAttribute("position");
      for (let i = 0; i < p.count; i += 2) box.expandByPoint(v.fromBufferAttribute(p, i).applyMatrix4(cam.matrixWorldInverse));
    });
    const c = box.getCenter(new THREE.Vector3());
    const s = box.getSize(new THREE.Vector3());
    const hw = Math.max(s.x / 2, ((s.y / 2) * W) / H) * 1.06;
    cam.left = c.x - hw;
    cam.right = c.x + hw;
    cam.top = c.y + (hw * H) / W;
    cam.bottom = c.y - (hw * H) / W;
    cam.near = 0.1;
    cam.far = 60;
    cam.updateProjectionMatrix();

    renderer.getClearColor(clear);
    const alpha = renderer.getClearAlpha();
    renderer.setRenderTarget(rt);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(scene, cam);
    renderer.readRenderTargetPixels(rt, 0, 0, W, H, px);
    renderer.setRenderTarget(null);
    renderer.setClearColor(clear, alpha);
    scene.remove(root);

    const img = g.createImageData(W, H);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const a = ((H - 1 - y) * W + x) * 4;
        const b = (y * W + x) * 4;
        const al = px[a + 3] / 255;
        for (let k = 0; k < 3; k++) img.data[b + k] = al > 0 ? 255 * Math.pow(Math.min(1, px[a + k] / 255 / al), 1 / 2.2) : 0;
        img.data[b + 3] = px[a + 3];
      }
    }
    g.putImageData(img, 0, 0);
    yield [w.id, cv.toDataURL("image/png")];
  }
  rt.dispose();
}
