// Optimized Two-Phase IDA* Rubik's Cube Solver
// Based on Kociemba's algorithm with extended search for shorter solutions
// Pure JS, uses typed arrays, deterministic node counting

import { BASIC, Cube } from './cube.mjs';

// Coordinates
const N_TWIST = 2187;
const N_FLIP = 2048;
const N_SLICE = 495;
const N_CORNERS = 40320;
const N_EDGES = 40320;

const T = {};

// Phase 2 moves: U, U2, U', R2, F2, D, D2, D', L2, B2
const MOVES2 = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];
const IN_MOVES2 = new Uint8Array(18);
for (const m of MOVES2) IN_MOVES2[m] = 1;

// Next move tables
const NEXT1 = Array.from({ length: 7 }, (_, last) => {
  const out = [];
  for (let face = 0; face < 6; face++) if (last === 6 || (face !== last && face !== last - 3)) for (let p = 0; p < 3; p++) out.push(face * 3 + p);
  return Int8Array.from(out);
});
const NEXT2 = Array.from({ length: 7 }, (_, last) => Int8Array.from(MOVES2.filter((m) => last === 6 || (((m / 3) | 0) !== last && ((m / 3) | 0) !== last - 3))));

const PARITY_MOVE = [
  [1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1],
  [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0],
];

function initTables() {
  if (T.ready) return;
  // Phase 1 coordinates
  T.twist = moveTable(true, 'twist', N_TWIST);
  T.flip = moveTable(false, 'flip', N_FLIP);
  T.slice = moveTable(false, 'slice', N_SLICE);

  // Phase 2 coordinates
  T.corners = moveTable(true, 'corners', N_CORNERS);
  T.edges = moveTable(false, 'edges', N_EDGES);

  // Pruning tables
  buildPruneTables();
  T.ready = true;
}

function moveTable(corners, name, size) {
  const table = new Int32Array(size * 18);
  const c = new Cube();
  const apply = corners ? 'cornerMultiply' : 'edgeMultiply';
  for (let i = 0; i < size; i++) {
    setCoord(c, name, i);
    for (let m = 0; m < 18; m++) {
      c[apply](BASIC[(m / 3) | 0]);
      c[apply](BASIC[(m / 3) | 0]);
      c[apply](BASIC[(m / 3) | 0]);
      table[i * 18 + m] = getCoord(c, name);
      // reset
      setCoord(c, name, i);
    }
  }
  return table;
}

function setCoord(c, name, v) {
  if (name === 'twist') {
    for (let i = 6; i >= 0; i--) { c.co[i] = v % 3; v = (v / 3) | 0; }
    let p = 0; for (let i = 0; i <= 6; i++) p += c.co[i]; c.co[7] = (3 - (p % 3)) % 3;
  } else if (name === 'flip') {
    for (let i = 10; i >= 0; i--) { c.eo[i] = v % 2; v = (v / 2) | 0; }
    let p = 0; for (let i = 0; i <= 10; i++) p += c.eo[i]; c.eo[11] = p % 2;
  } else if (name === 'slice') {
    // FR, FL, BL, BR edges positions
    for (let i = 0; i < 12; i++) c.ep[i] = -1;
    const edges = [8, 9, 10, 11];
    for (let i = 3; i >= 0; i--) {
      c.ep[v % 12] = edges[i];
      v = (v / 12) | 0;
    }
    let fill = 0;
    for (let i = 0; i < 12; i++) if (c.ep[i] === -1) { while (edges.includes(fill)) fill++; c.ep[i] = fill++; }
    for (let i = 0; i < 12; i++) c.eo[i] = 0;
  } else if (name === 'corners') {
    for (let i = 0; i < 8; i++) c.cp[i] = i;
    for (let i = 1; i < 8; i++) {
      const f = v % (i + 1); v = (v / (i + 1)) | 0;
      const t = c.cp[i]; c.cp[i] = c.cp[f]; c.cp[f] = t;
    }
    for (let i = 0; i < 8; i++) c.co[i] = 0;
  } else if (name === 'edges') {
    for (let i = 0; i < 12; i++) c.ep[i] = i;
    for (let i = 1; i < 12; i++) {
      const f = v % (i + 1); v = (v / (i + 1)) | 0;
      const t = c.ep[i]; c.ep[i] = c.ep[f]; c.ep[f] = t;
    }
    for (let i = 0; i < 12; i++) c.eo[i] = 0;
  }
}

function getCoord(c, name) {
  if (name === 'twist') {
    let v = 0; for (let i = 0; i <= 6; i++) v = 3 * v + c.co[i]; return v;
  }
  if (name === 'flip') {
    let v = 0; for (let i = 0; i <= 10; i++) v = 2 * v + c.eo[i]; return v;
  }
  if (name === 'slice') {
    let idx = 0; const edges = [8, 9, 10, 11];
    for (let i = 0; i < 4; i++) for (let j = 0; j < 12; j++) if (c.ep[j] === edges[i]) { idx = idx * 12 + j; break; }
    return idx;
  }
  if (name === 'corners') {
    let v = 0;
    for (let i = 7; i >= 0; i--) {
      v = v * (i + 1);
      let s = 0; for (let j = 0; j < i; j++) if (c.cp[j] > c.cp[i]) s++;
      v += s;
    }
    return v;
  }
  if (name === 'edges') {
    let v = 0;
    for (let i = 11; i >= 0; i--) {
      v = v * (i + 1);
      let s = 0; for (let j = 0; j < i; j++) if (c.ep[j] > c.ep[i]) s++;
      v += s;
    }
    return v;
  }
  return 0;
}

function buildPruneTables() {
  // Phase 1 pruning
  T.twistSlice = new Uint8Array(N_TWIST * N_SLICE).fill(255);
  T.flipSlice = new Uint8Array(N_FLIP * N_SLICE).fill(255);
  T.twistSlice[0] = 0; T.flipSlice[0] = 0;

  for (let d = 0; ; d++) {
    let done1 = 0, done2 = 0;
    for (let i = 0; i < N_TWIST * N_SLICE; i++) if (T.twistSlice[i] === d) done1++;
    for (let i = 0; i < N_FLIP * N_SLICE; i++) if (T.flipSlice[i] === d) done2++;
    if (done1 === N_TWIST * N_SLICE && done2 === N_FLIP * N_SLICE) break;

    for (let i = 0; i < N_TWIST * N_SLICE; i++) if (T.twistSlice[i] === d) {
      const tw = i % N_TWIST; const sl = (i / N_TWIST) | 0;
      for (let m = 0; m < 18; m++) {
        const ntw = T.twist[tw * 18 + m];
        const nsl = T.slice[sl * 18 + m];
        const j = ntw + nsl * N_TWIST;
        if (T.twistSlice[j] === 255) T.twistSlice[j] = d + 1;
      }
    }
    for (let i = 0; i < N_FLIP * N_SLICE; i++) if (T.flipSlice[i] === d) {
      const fl = i % N_FLIP; const sl = (i / N_FLIP) | 0;
      for (let m = 0; m < 18; m++) {
        const nfl = T.flip[fl * 18 + m];
        const nsl = T.slice[sl * 18 + m];
        const j = nfl + nsl * N_FLIP;
        if (T.flipSlice[j] === 255) T.flipSlice[j] = d + 1;
      }
    }
  }

  // Phase 2 pruning
  T.cornersPrune = new Uint8Array(N_CORNERS).fill(255);
  T.edgesPrune = new Uint8Array(N_EDGES).fill(255);
  T.cornersPrune[0] = 0; T.edgesPrune[0] = 0;

  for (let d = 0; ; d++) {
    let done1 = 0, done2 = 0;
    for (let i = 0; i < N_CORNERS; i++) if (T.cornersPrune[i] === d) done1++;
    for (let i = 0; i < N_EDGES; i++) if (T.edgesPrune[i] === d) done2++;
    if (done1 === N_CORNERS && done2 === N_EDGES) break;

    for (let i = 0; i < N_CORNERS; i++) if (T.cornersPrune[i] === d) {
      for (let mi = 0; mi < 10; mi++) {
        const j = T.corners[i * 10 + mi];
        if (T.cornersPrune[j] === 255) T.cornersPrune[j] = d + 1;
      }
    }
    for (let i = 0; i < N_EDGES; i++) if (T.edgesPrune[i] === d) {
      for (let mi = 0; mi < 10; mi++) {
        const j = T.edges[i * 10 + mi];
        if (T.edgesPrune[j] === 255) T.edgesPrune[j] = d + 1;
      }
    }
  }
}

// Search state
const path = new Int8Array(64);

export function solve(cube, { maxNodes = 50_000_000 } = {}) {
  initTables();

  const twist0 = getCoord(cube, 'twist');
  const flip0 = getCoord(cube, 'flip');
  const slice0 = getCoord(cube, 'slice');
  const corner0 = getCoord(cube, 'corners');
  const edge0 = getCoord(cube, 'edges');

  let best = null;
  let bestLen = 31;
  let nodes = 0;
  let stop = false;

  function dist1(twist, flip, slice) {
    return Math.max(T.twistSlice[twist * N_SLICE + slice], T.flipSlice[flip * N_SLICE + slice]);
  }

  function dist2(corner, edge) {
    return Math.max(T.cornersPrune[corner], T.edgesPrune[edge]);
  }

  function phase2(depth, togo, corner, edge, last) {
    if (++nodes > maxNodes) { stop = true; return false; }
    if (togo === 0) return dist2(corner, edge) === 0;
    if (dist2(corner, edge) > togo) return false;

    const next = NEXT2[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      if (phase2(depth + 1, togo - 1,
          T.corners[corner * 10 + ((m / 3) | 0)],
          T.edges[edge * 10 + ((m / 3) | 0)],
          (m / 3) | 0)) return true;
      if (stop) return false;
    }
    return false;
  }

  function phase1(depth, togo, twist, flip, slice, last) {
    if (++nodes > maxNodes) { stop = true; return; }
    if (togo === 0) {
      if (dist1(twist, flip, slice) === 0 && (depth === 0 || !IN_MOVES2[path[depth - 1]])) {
        const corner = corner0, edge = edge0;
        const d2min = dist2(corner, edge);
        for (let d2 = d2min; depth + d2 < bestLen; d2++) {
          if (phase2(depth, d2, corner, edge, depth === 0 ? 6 : (path[depth - 1] / 3) | 0)) {
            best = Array.from(path.subarray(0, depth + d2));
            bestLen = depth + d2;
            return;
          }
          if (stop) return;
        }
      }
      return;
    }
    if (dist1(twist, flip, slice) > togo) return;

    const next = NEXT1[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      phase1(depth + 1, togo - 1,
          T.twist[twist * 18 + m],
          T.flip[flip * 18 + m],
          T.slice[slice * 18 + m],
          (m / 3) | 0);
      if (stop) return;
    }
  }

  for (let d1 = 0; d1 < bestLen && !stop; d1++) phase1(0, d1, twist0, flip0, slice0, 6);
  return { moves: best, nodes };
}