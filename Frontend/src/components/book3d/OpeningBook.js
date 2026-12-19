// Web only (draws its page textures on a 2D canvas). A hardcover that opens and turns its
// pages as `progress.current` goes from 0 to 1. Used by the landing page.
import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from './fiber';
import { colors } from '../../theme';

const W = 1.7, H = 2.35, D = 0.34, BOARD = 0.07;
const PAGE_W = W - 0.08, PAGE_H = H - 0.1;
const SEGMENTS = 24;
const PAPER = '#F7F0E1';
const FONT = '"Segoe UI", system-ui, sans-serif';

const ramp = (p, a, b) => {
  const t = Math.min(1, Math.max(0, (p - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function canvasTexture(draw) {
  const canvas = document.createElement('canvas');
  canvas.width = 700;
  canvas.height = 960;
  draw(canvas.getContext('2d'), 700, 960);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// Cloth-bound, gold-blocked: an arched window at night, an open book, and the questions rising from it.
const coverTexture = () => canvasTexture((g, w, h) => {
  g.fillStyle = colors.accent;
  g.fillRect(0, 0, w, h);
  // cloth weave
  for (let y = 0; y < h; y += 4) { g.fillStyle = 'rgba(255,255,255,0.045)'; g.fillRect(0, y, w, 1); }
  for (let x = 0; x < w; x += 4) { g.fillStyle = 'rgba(0,0,0,0.05)'; g.fillRect(x, 0, 1, h); }

  const foil = g.createLinearGradient(0, 0, w, h);
  [[0, '#F7DFA0'], [0.35, '#D9AA55'], [0.55, '#FFF0C2'], [0.8, '#D4A24C'], [1, '#F3D68E']]
    .forEach(([at, c]) => foil.addColorStop(at, c));
  g.strokeStyle = foil;
  g.lineWidth = 6;
  g.strokeRect(34, 34, w - 68, h - 68);
  g.lineWidth = 2;
  g.strokeRect(50, 50, w - 100, h - 100);

  g.textAlign = 'center';
  g.fillStyle = '#FFF4EC';
  g.font = `900 116px ${FONT}`;
  g.fillText('bookora.', w / 2, 196);

  const arch = () => {
    g.beginPath();
    g.moveTo(130, 760);
    g.lineTo(130, 480);
    g.arc(w / 2, 480, w / 2 - 130, Math.PI, 0);
    g.lineTo(w - 130, 760);
    g.closePath();
  };
  arch();
  g.fillStyle = '#241A16';
  g.fill();
  g.lineWidth = 7;
  g.stroke();

  g.save();
  arch();
  g.clip();
  const glow = g.createRadialGradient(w / 2, 660, 10, w / 2, 660, 300);
  glow.addColorStop(0, 'rgba(255,196,130,0.55)');
  glow.addColorStop(1, 'rgba(255,196,130,0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, w, h);

  // four-pointed sparks, larger as they rise
  const spark = (x, y, r) => {
    g.beginPath();
    g.moveTo(x, y - r);
    g.quadraticCurveTo(x, y, x + r, y);
    g.quadraticCurveTo(x, y, x, y + r);
    g.quadraticCurveTo(x, y, x - r, y);
    g.quadraticCurveTo(x, y, x, y - r);
    g.fillStyle = foil;
    g.fill();
  };
  [[350, 350, 54], [262, 446, 26], [446, 432, 32], [318, 520, 17], [402, 540, 13], [220, 558, 11], [488, 540, 14], [362, 590, 9]]
    .forEach(([x, y, r]) => spark(x, y, r));

  // the open book
  [-1, 1].forEach((side) => {
    const x = (d) => w / 2 + side * d;
    g.beginPath();
    g.moveTo(x(0), 660);
    g.quadraticCurveTo(x(80), 610, x(180), 634);
    g.lineTo(x(180), 708);
    g.quadraticCurveTo(x(80), 688, x(0), 730);
    g.closePath();
    g.fillStyle = '#F7F0E1';
    g.fill();
    g.strokeStyle = 'rgba(36,26,22,0.28)';
    g.lineWidth = 3;
    [22, 44].forEach((dy) => {
      g.beginPath();
      g.moveTo(x(14), 658 + dy);
      g.quadraticCurveTo(x(82), 622 + dy, x(166), 640 + dy);
      g.stroke();
    });
  });
  g.restore();

  g.fillStyle = '#FFF4EC';
  g.font = `700 44px ${FONT}`;
  g.fillText('Read it. Then ask it.', w / 2, 852);
});

// A printed page: a heading, a few lines, and grey bars standing in for body text.
const pageTexture = (heading, lines = [], mark) => canvasTexture((g, w, h) => {
  g.fillStyle = PAPER;
  g.fillRect(0, 0, w, h);
  g.fillStyle = colors.ink;
  g.font = `800 56px ${FONT}`;
  g.fillText(heading, 70, 140);
  g.font = `400 36px ${FONT}`;
  lines.forEach((line, i) => g.fillText(line, 70, 230 + i * 58));
  let y = 260 + lines.length * 58;
  if (mark) {
    g.fillStyle = colors.accentSoft;
    g.fillRect(58, y - 6, w - 116, 108);
    g.fillStyle = colors.ink;
    g.font = `700 34px ${FONT}`;
    g.fillText(mark, 80, y + 60);
    y += 160;
  }
  g.fillStyle = 'rgba(27,26,23,0.16)';
  for (let i = 0; y < h - 90; y += 42, i++) g.fillRect(70, y, (w - 140) * (i % 5 === 4 ? 0.55 : 1), 12);
});

/** One leaf that bends while it turns: each strip lags a little behind the one nearer the spine. */
function Leaf({ index, count, front, back, progress }) {
  const geometry = useMemo(() => new THREE.PlaneGeometry(PAGE_W, PAGE_H, SEGMENTS, 1), []);
  const backMap = useMemo(() => {
    const t = back.clone(); // mirrored, so it reads correctly once the leaf is on the left
    t.wrapS = THREE.RepeatWrapping;
    t.repeat.x = -1;
    t.offset.x = 1;
    return t;
  }, [back]);
  const group = useRef();

  useFrame(() => {
    const p = ramp(progress.current, 0.42 + index * 0.17, 0.6 + index * 0.17);
    const angle = p * Math.PI;
    const curl = Math.sin(angle) * 0.9;
    const pos = geometry.attributes.position;
    let x = 0, z = 0;
    for (let s = 0; s <= SEGMENTS; s++) {
      if (s > 0) {
        const a = angle - curl * (s / SEGMENTS - 0.35);
        x += Math.cos(a) * (PAGE_W / SEGMENTS);
        z += Math.max(0, Math.sin(a)) * (PAGE_W / SEGMENTS);
      }
      for (const row of [0, 1]) pos.setXYZ(row * (SEGMENTS + 1) + s, x, row ? -PAGE_H / 2 : PAGE_H / 2, z);
    }
    pos.needsUpdate = true;
    geometry.computeVertexNormals();
    // Top of the right-hand stack before turning, top of the left-hand stack after
    group.current.position.z = D / 2 + THREE.MathUtils.lerp(0.004 * (count - index), 0.024 + 0.004 * (index + 1), p);
  });

  return (
    <group ref={group}>
      <mesh geometry={geometry} frustumCulled={false}>
        <meshStandardMaterial map={front} roughness={0.95} side={THREE.FrontSide} />
      </mesh>
      <mesh geometry={geometry} frustumCulled={false}>
        <meshStandardMaterial map={backMap} roughness={0.95} side={THREE.BackSide} />
      </mesh>
    </group>
  );
}

export default function OpeningBook({ target, still }) {
  const book = useRef();
  const cover = useRef();
  const progress = useRef(0);
  const { viewport } = useThree();

  const tex = useMemo(() => ({
    cover: coverTexture(),
    inside: pageTexture('This book is yours.', ['Read it at your pace.', 'Stuck on a line? Ask.']),
    leaves: [
      [pageTexture('React hooks', ['State and effects inside', 'a plain function.'], 'What is a hook?'),
        pageTexture('In plain words', ['A hook lets a component', 'remember things between', 'renders.'])],
      [pageTexture('FastAPI', ['Type hints describe', 'what a request holds.'], 'Why use type hints?'),
        pageTexture('In plain words', ['FastAPI checks the data', 'before your code', 'ever sees it.'])],
      [pageTexture('Language', ['Text is split into', 'small pieces first.'], 'What is a token?'),
        pageTexture('In plain words', ['A word, or part of one,', 'that a model reads', 'as a single unit.'])],
    ],
    last: pageTexture('Your turn.', ['Ask the next question.']),
  }), []);

  useFrame((state, dt) => {
    // Ease towards the scroll position so a flicked scroll wheel still reads as motion
    progress.current += (target.current - progress.current) * (still ? 1 : 1 - Math.exp(-dt * 8));
    const open = ramp(progress.current, 0.12, 0.36);
    const t = still ? 0 : state.clock.getElapsedTime();
    const rest = 1 - open;

    cover.current.rotation.y = -open * Math.PI;
    const b = book.current;
    b.rotation.y = rest * (-0.5 + Math.sin(t * 0.6) * 0.14) + (still ? 0 : state.pointer.x * 0.16);
    b.rotation.x = -open * 0.38 + rest * 0.06 - (still ? 0 : state.pointer.y * 0.1);
    b.rotation.z = rest * 0.04;
    b.position.y = (still ? 0 : Math.sin(t * 1.1) * 0.1) - 0.1;
    // Closed, the book is one page wide; open, two. Keep it centred and inside the canvas.
    const span = W * (1.25 + open);
    b.scale.setScalar(Math.min(0.95, viewport.width / span, viewport.height / (H * 1.42)));
    b.position.x = -(W / 2) * rest * b.scale.x;
  });

  return (
    <>
      <ambientLight intensity={1.75} />
      <directionalLight position={[2, 3, 5]} intensity={1.1} />
      <directionalLight position={[-4, -1, 2]} intensity={0.35} color="#ffd9c7" />
      <group ref={book}>
        {/* back board, page block and spine */}
        <mesh position={[W / 2, 0, -D / 2 - BOARD / 2]}>
          <boxGeometry args={[W, H, BOARD]} />
          <meshStandardMaterial color={colors.accent} roughness={0.55} />
        </mesh>
        <mesh position={[PAGE_W / 2, 0, 0]}>
          <boxGeometry args={[PAGE_W, PAGE_H, D]} />
          <meshStandardMaterial color={PAPER} roughness={0.95} />
        </mesh>
        <mesh position={[-BOARD / 2, 0, -BOARD / 2]}>
          <boxGeometry args={[BOARD, H, D + BOARD]} />
          <meshStandardMaterial color="#C4451F" roughness={0.55} />
        </mesh>
        <mesh position={[PAGE_W / 2, 0, D / 2 + 0.001]}>
          <planeGeometry args={[PAGE_W, PAGE_H]} />
          <meshStandardMaterial map={tex.last} roughness={0.95} />
        </mesh>

        {tex.leaves.map(([front, back], i) => (
          <Leaf key={i} index={i} count={tex.leaves.length} front={front} back={back} progress={progress} />
        ))}

        {/* front cover, hinged on the spine */}
        <group ref={cover} position={[0, 0, D / 2 + 0.022]}>
          <mesh position={[W / 2, 0, BOARD / 2]}>
            <boxGeometry args={[W, H, BOARD]} />
            <meshStandardMaterial color={colors.accent} roughness={0.55} />
          </mesh>
          <mesh position={[W / 2, 0, BOARD + 0.001]}>
            <planeGeometry args={[W, H]} />
            <meshStandardMaterial map={tex.cover} roughness={0.6} />
          </mesh>
          <mesh position={[PAGE_W / 2, 0, -0.001]} rotation={[0, Math.PI, 0]}>
            <planeGeometry args={[PAGE_W, PAGE_H]} />
            <meshStandardMaterial map={tex.inside} roughness={0.95} />
          </mesh>
        </group>
      </group>
    </>
  );
}
