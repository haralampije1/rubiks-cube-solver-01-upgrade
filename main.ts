// rubiks-cube-solver-01 entry: two-phase solver with extended search for shorter solutions
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Cube, moveName } from './cube.mjs';
import { initTables, solve } from './twophase.mjs';

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

initTables();

// Total node budget: 500M nodes across all 10 cubes
const NODES_PER_CUBE = 50_000_000;

for (const id of readdirSync(I).sort()) {
  const cube = Cube.fromFacelets(readFileSync(join(I, id, 'cube.txt'), 'utf8').trim());
  if (cube === null) throw new Error(`${id}/cube.txt names no cube`);

  const { moves } = solve(cube, { maxLength: 24, nodes: NODES_PER_CUBE, first: false });

  console.error(`${id}: ${moves?.length ?? 0} moves, nodes=${NODES_PER_CUBE}`);

  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), (moves ?? []).map(moveName).join(' ') + '\n');
}