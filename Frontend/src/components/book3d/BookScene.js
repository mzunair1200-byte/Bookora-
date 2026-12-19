import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { useFrame, useLoader } from './fiber';
import { BLENDER_BOOK_MODEL, TINT_MATERIALS } from './model';
import { modelSource } from './modelUrl';

const STILL = Platform.OS === 'web' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Gentle float + slow turn, like a book hovering on a shelf.
 *  The base angle keeps the spine and page edges in view so it always reads as 3D. */
function useFloat(ref, { speed = 0.6, sway = 0.28, turn = 0.62 } = {}) {
  useFrame((state) => {
    if (!ref.current) return;
    const t = STILL ? 0 : state.clock.getElapsedTime();
    ref.current.rotation.y = turn + Math.sin(t * speed) * sway;
    ref.current.rotation.x = 0.12 + Math.sin(t * speed * 0.7) * 0.05;
    ref.current.position.y = Math.sin(t * 1.2) * 0.08;
  });
}

/** The book's own picture as a texture. Null until it loads, or if it can't, so the plain cover stays.
 *  Web only: three's image loader needs a DOM, which the phone app doesn't have. */
function useCoverTexture(url) {
  const [texture, setTexture] = useState(null);
  useEffect(() => {
    setTexture(null);
    if (!url || Platform.OS !== 'web') return undefined;
    let live = true;
    new THREE.TextureLoader().setCrossOrigin('anonymous').load(url, (t) => {
      if (!live) return t.dispose();
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 8;
      return setTexture(t);
    });
    return () => { live = false; };
  }, [url]);
  return texture;
}

/** The picture, laid just above the front board. Unlit, so it keeps the printed colours. */
function CoverArt({ texture, width, height, position }) {
  if (!texture) return null;
  return (
    <mesh position={position}>
      <planeGeometry args={[width, height]} />
      <meshBasicMaterial map={texture} toneMapped={false} />
    </mesh>
  );
}

/** Procedural hardcover: two boards, a page block and a spine. */
function ProceduralBook({ color, accent, art }) {
  const group = useRef();
  useFloat(group, art ? { turn: 0.42 } : undefined);
  const W = 1.4, H = 2, D = 0.36, BOARD = 0.06;

  return (
    <group ref={group}>
      {/* front + back boards */}
      <mesh position={[0, 0, D / 2 - BOARD / 2]}>
        <boxGeometry args={[W, H, BOARD]} />
        <meshStandardMaterial color={color} roughness={0.55} />
      </mesh>
      <mesh position={[0, 0, -D / 2 + BOARD / 2]}>
        <boxGeometry args={[W, H, BOARD]} />
        <meshStandardMaterial color={color} roughness={0.55} />
      </mesh>
      {/* page block, slightly inset from the boards */}
      <mesh position={[0.04, 0, 0]}>
        <boxGeometry args={[W - 0.1, H - 0.08, D - BOARD * 2]} />
        <meshStandardMaterial color="#F3ECDD" roughness={0.9} />
      </mesh>
      {/* spine */}
      <mesh position={[-W / 2 + BOARD / 2, 0, 0]}>
        <boxGeometry args={[BOARD, H, D]} />
        <meshStandardMaterial color={color} roughness={0.5} />
      </mesh>
      {/* accent band on the cover */}
      <mesh position={[0, 0.25, D / 2 + 0.001]}>
        <planeGeometry args={[W, 0.12]} />
        <meshStandardMaterial color={accent} roughness={0.4} />
      </mesh>
      <CoverArt texture={art} width={W - 0.08} height={H - 0.04} position={[0.04, 0, D / 2 + 0.004]} />
    </group>
  );
}

/** The Blender .glb, with the materials in TINT_MATERIALS recoloured to match the book. */
function BlenderBook({ color, accent, art }) {
  const group = useRef();
  useFloat(group, art ? { turn: 0.42 } : undefined);
  const gltf = useLoader(GLTFLoader, modelSource(BLENDER_BOOK_MODEL));
  const scene = useMemo(() => {
    const s = gltf.scene.clone(true);
    const tints = { color, accent };
    s.traverse((o) => {
      if (!o.isMesh || !o.material) return;
      const role = TINT_MATERIALS[o.material.name];
      if (role && tints[role]) {
        o.material = o.material.clone(); // clone so other books on screen keep their colours
        o.material.color = new THREE.Color(tints[role]);
      }
      // Fully metallic surfaces render black without an environment map to reflect,
      // so drop them to a satin metal that still catches the scene's lights.
      if (o.material.metalness > 0.5) {
        o.material = o.material.clone();
        o.material.metalness = 0.35;
        o.material.roughness = Math.max(o.material.roughness, 0.35);
      }
    });
    return s;
  }, [gltf, color, accent]);
  // Measure the model so the picture fits whatever .glb is dropped in
  const front = useMemo(() => {
    const s = gltf.scene.clone(true);
    s.updateMatrixWorld(true);
    const board = new THREE.Box3();
    s.traverse((o) => { if (o.isMesh && o.material?.name === 'Cover') board.expandByObject(o); });
    const all = new THREE.Box3().setFromObject(s);
    const box = board.isEmpty() ? all : board;
    const size = box.getSize(new THREE.Vector3());
    const mid = box.getCenter(new THREE.Vector3());
    return { width: (size.x - 0.1) * 0.96, height: (size.y - 0.04) * 0.96, position: [(mid.x + 0.04) * 0.96, mid.y * 0.96, all.max.z * 0.96 + 0.03] };
  }, [gltf]);
  // The model is ~2.08 units tall; scale it to match the procedural book (2 units)
  return (
    <group ref={group}>
      <primitive object={scene} scale={0.96} />
      <CoverArt texture={art} {...front} />
    </group>
  );
}

/** If the .glb fails to load (bad path, old phone), keep showing the procedural book. */
class ModelBoundary extends React.Component {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(err) {
    console.warn('Book model failed to load, using procedural book:', err?.message);
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

export default function BookScene({ color = '#1F3A5F', accent = '#E4572E', coverUrl }) {
  const art = useCoverTexture(coverUrl);
  const plain = <ProceduralBook color={color} accent={accent} art={art} />;
  return (
    <>
      <ambientLight intensity={0.7} />
      <directionalLight position={[3, 4, 5]} intensity={1.6} />
      <directionalLight position={[-4, -2, -3]} intensity={0.35} color="#ffd9c7" />
      {BLENDER_BOOK_MODEL ? (
        // While the .glb loads, or if it fails, show the procedural book
        <ModelBoundary fallback={plain}>
          <Suspense fallback={plain}>
            <BlenderBook color={color} accent={accent} art={art} />
          </Suspense>
        </ModelBoundary>
      ) : (
        plain
      )}
    </>
  );
}
