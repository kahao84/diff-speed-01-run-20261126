// main.ts: harness driver for diff-speed bounty
// Reads cases from /input/cases.json, calls run() from solve.js, writes /output/answers.json
//
// Runs under node22 with --no-incremental-marking (house baseline rule)
// Entry point for the competition harness

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setFlagsFromString } from 'node:v8';

// V8's incremental marking off, as required by the rules:
// the house baseline runs with --no-incremental-marking, and entries may tune V8's flags
setFlagsFromString('--no-incremental-marking');

// Import solve.js run function using the same URL approach as the house baseline
const { run } = (await import(new URL('./solve.js', import.meta.url).href)) as {
  run: (input: unknown) => unknown;
};

const INPUT_DIR = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Read cases from /input/cases.json
const casesJson = readFileSync(join(INPUT_DIR, 'cases.json'), 'utf8');
const cases = JSON.parse(casesJson) as { id: string; input: { old: string; new: string } }[];

// Run each case and collect answers
const answers: unknown[] = [];
for (const c of cases) {
  answers.push(run(c.input));
}

// Write answers to /output/answers.json
writeFileSync(join(OUTPUT_DIR, 'answers.json'), JSON.stringify(answers));