// Dev-only: inspect a GLB — http://localhost:5173/?model=/models/turtle.glb&view=front[&ortho=1]
// ortho=1: model normalised to 1.75 m (feet at 0, body centred), orthographic camera, 10 cm grid.
import { Suspense, useEffect, useMemo } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { normalizeTurtleScene } from '../characters/glbTurtle.js';

function Model({ url, view, ortho }) {
  const { scene } = useGLTF(url);
  const camera = useThree((s) => s.camera);
  const obj = useMemo(() => (ortho ? normalizeTurtleScene(scene.clone(true)) : scene), [scene, ortho]);
  useEffect(() => {
    const box = new THREE.Box3().setFromObject(obj);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    window.__model = { size: size.toArray(), center: center.toArray(), min: box.min.toArray(), max: box.max.toArray(), analysis: ortho ? null : analyze(obj, box) };
    const dirs = { front: [0, 0, 1], back: [0, 0, -1], side: [1, 0, 0], left: [-1, 0, 0], top: [0, 1, 0.01], three: [0.7, 0.35, 0.7] };
    const dir = new THREE.Vector3(...(dirs[view] ?? dirs.three)).normalize();
    if (ortho) {
      camera.position.set(0, 0.9, 0).addScaledVector(dir, 10);
      camera.lookAt(0, 0.9, 0);
    } else {
      const d = Math.max(size.x, size.y, size.z) * 1.6;
      camera.position.copy(center).addScaledVector(dir, d);
      camera.near = d / 100;
      camera.far = d * 10;
      camera.lookAt(center);
    }
    camera.updateProjectionMatrix();
  }, [obj, camera, view, ortho]);
  return <primitive object={obj} />;
}

/** 10 cm grid planes behind the model (front: XY, side: ZY). */
function Grids() {
  const lines = useMemo(() => {
    const pts = [];
    for (let i = -10; i <= 10; i++) {
      const a = i / 10;
      pts.push(a, -0.1, 0, a, 1.9, 0);
    }
    for (let j = -1; j <= 19; j++) {
      const b = j / 10;
      pts.push(-1, b, 0, 1, b, 0);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    return g;
  }, []);
  return (
    <>
      <lineSegments geometry={lines} position={[0, 0, -1.5]}>
        <lineBasicMaterial color="#9a9a9a" transparent opacity={0.6} />
      </lineSegments>
      <lineSegments geometry={lines} position={[-1.5, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
        <lineBasicMaterial color="#9a9a9a" transparent opacity={0.6} />
      </lineSegments>
    </>
  );
}

/** Anatomy probe: connected components + left/right cross-sections, normalised to a 1.75 m height. */
function analyze(scene, box) {
  scene.updateMatrixWorld(true);
  let mesh = null;
  scene.traverse((o) => o.isMesh && !mesh && (mesh = o));
  const g = mesh.geometry;
  const pos = g.attributes.position;
  const H = box.max.y - box.min.y;
  const k = 1.75 / H;
  const P = [];
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
    P.push([(v.x - (box.min.x + box.max.x) / 2) * k, (v.y - box.min.y) * k, (v.z - (box.min.z + box.max.z) / 2) * k]);
  }
  return { scale: k, count: P.length };
}

export function ModelViewer({ url, view, ortho }) {
  return (
    <div style={{ position: 'fixed', inset: 0, background: '#3a3a3a' }}>
      <Canvas orthographic={ortho} camera={ortho ? { zoom: 400, near: 0.1, far: 50 } : { fov: 35 }}>
        <ambientLight intensity={1.2} />
        <directionalLight position={[3, 5, 4]} intensity={2} />
        <Suspense fallback={null}>
          <Model url={url} view={view} ortho={ortho} />
        </Suspense>
        {ortho && <Grids />}
      </Canvas>
    </div>
  );
}
