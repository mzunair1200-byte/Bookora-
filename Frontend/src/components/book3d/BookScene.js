import React, { Suspense, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { useFrame, useLoader } from './fiber';
import { BLENDER_BOOK_MODEL, TINT_MATERIAL_NAME } from './model';

/** Gentle float + slow turn, like a book hovering on a shelf.
 *  The base angle keeps the spine and page edges in view so it always reads as 3D. */
function useFloat(ref, { speed = 0.6, sway = 0.28 } = {}) {
  useFrame((state) => {
    if (!ref.current) return;
    const t = state.clock.getElapsedTime();
    ref.current.rotation.y = 0.62 + Math.sin(t * speed) * sway;
    ref.current.rotation.x = 0.12 + Math.sin(t * speed * 0.7) * 0.05;
    ref.current.position.y = Math.sin(t * 1.2) * 0.08;
  });
}

/** Procedural hardcover: two boards, a page block and a spine. */
function ProceduralBook({ color, accent }) {
  const group = useRef();
  useFloat(group);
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
    </group>
  );
}

/** Your Blender .glb, tinted to the book's color if TINT_MATERIAL_NAME is set. */
function BlenderBook({ color }) {
  const group = useRef();
  useFloat(group);
  const gltf = useLoader(GLTFLoader, BLENDER_BOOK_MODEL);
  const scene = useMemo(() => {
    const s = gltf.scene.clone(true);
    if (TINT_MATERIAL_NAME) {
      s.traverse((o) => {
        if (o.isMesh && (o.name === TINT_MATERIAL_NAME || o.material?.name === TINT_MATERIAL_NAME)) {
          o.material = o.material.clone();
          o.material.color = new THREE.Color(color);
        }
      });
    }
    return s;
  }, [gltf, color]);
  return <primitive ref={group} object={scene} />;
}

export default function BookScene({ color = '#1F3A5F', accent = '#E4572E' }) {
  return (
    <>
      <ambientLight intensity={0.7} />
      <directionalLight position={[3, 4, 5]} intensity={1.6} />
      <directionalLight position={[-4, -2, -3]} intensity={0.35} color="#ffd9c7" />
      {BLENDER_BOOK_MODEL ? (
        // While the .glb loads (or if it fails to), show the procedural book
        <Suspense fallback={<ProceduralBook color={color} accent={accent} />}>
          <BlenderBook color={color} />
        </Suspense>
      ) : (
        <ProceduralBook color={color} accent={accent} />
      )}
    </>
  );
}
