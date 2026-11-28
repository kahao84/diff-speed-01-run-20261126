// Fast line diff for the diff-speed bounty.
//
// Returns, for { old, new }, exactly the patch makefun-diff 1.0.0 returns:
// "makefun-diff/1 old=N new=M hunks=H deleted=D inserted=I", then one hunk
// per change run with up to 3 kept lines of context. The rule, from RULES.txt:
// lines split on "\n" only; common prefix, then common suffix; between them
// Myers's greedy search (furthest into the old text on each diagonal, the
// deletion winning a tie, no move past either end, every equal run followed
// as far as it goes, first path to both ends wins); runs at most 6 kept lines
// apart share a hunk; a line with no trailing newline is written with one
// followed by "%" on its own line; identical texts are the header alone.
//
// Speed shape (why this beats the reference): the reference walks the search
// with one heap object per step and compares strings in its inner loop. This
// version interns every distinct line to an integer id once, then runs the
// whole search on Int32Arrays: one flat V array, one snapshot per edit
// distance for the backtrack, no allocation inside the search at all.

const KEEP = 0;
const DELETE = 1;
const INSERT = 2;

/** No diagonal can reach this far: the marker for "unreached". */
const NEG = -1000000000;

/** A text's lines, each with its "\n" (the last one without, when the text does not end in one). */
function tokenize(text) {
  const parts = text.split('\n');
  const lines = [];
  const last = parts.length - 1;
  for (let i = 0; i < last; i++) lines.push(parts[i] + '\n');
  if (parts[last] !== '') lines.push(parts[last]);
  return lines;
}

/**
 * The edit script of the middle slices as ops (KEEP/DELETE/INSERT), in order.
 * a and b hold interned line ids. Classic Myers over a V array: v[k] is the
 * furthest old-lines-consumed reached with d edits on diagonal k = x - y.
 * trace[d] keeps the V row after d edits (diagonals -d..d) for the backtrack.
 */
function myersOps(a, b) {
  const n = a.length;
  const m = b.length;
  const max = n + m;
  const off = max + 1;
  // One working row; diagonals of opposite parity to d are never written at
  // step d, so reads of v[k-1] / v[k+1] always see the previous step's row.
  const v = new Int32Array(2 * max + 3);
  v.fill(NEG);
  const trace = [];

  // d = 0: the snake from (0, 0) on diagonal 0.
  let x = 0;
  while (x < n && x < m && a[x] === b[x]) x++;
  v[off] = x;
  trace.push(v.slice(off, off + 1));
  let D = 0;
  let done = x >= n && x >= m;

  for (let d = 1; d <= max && !done; d++) {
    for (let k = -d; k <= d; k += 2) {
      // Deletion from k-1: allowed while the move stays inside the old text.
      const delV = v[off + k - 1];
      const delOK = delV > NEG / 2 && delV < n;
      // Insertion from k+1: allowed while the move stays inside the new text.
      const insV = v[off + k + 1];
      const insOK = insV > NEG / 2 && insV - 1 - k < m;
      // Furthest into the old text wins; the deletion wins a tie.
      const delX = delOK ? delV + 1 : NEG;
      const insX = insOK ? insV : NEG;
      if (delX <= NEG / 2 && insX <= NEG / 2) {
        v[off + k] = NEG;
        continue;
      }
      x = delX >= insX ? delX : insX;
      let y = x - k;
      while (x < n && y < m && a[x] === b[y]) {
        x++;
        y++;
      }
      v[off + k] = x;
      if (x >= n && y >= m) {
        D = d;
        done = true;
        break;
      }
    }
    trace.push(v.slice(off - d, off + d + 1));
  }
  if (!done) throw new Error('diff: the search ended without reaching both ends');

  // Backtrack from (n, m), deciding each step from the previous row with the
  // same furthest-into-old / deletion-wins rule the forward pass used.
  const ops = [];
  x = n;
  let y = m;
  for (let d = D; d >= 1; d--) {
    const prev = trace[d - 1];
    const span = d - 1;
    const k = x - y;
    const at = (kk) => (kk < -span || kk > span ? NEG : prev[kk + span]);
    const delV = at(k - 1);
    const insV = at(k + 1);
    const delOK = delV > NEG / 2 && delV < n;
    const insOK = insV > NEG / 2 && insV - 1 - k < m;
    const delX = delOK ? delV + 1 : NEG;
    const insX = insOK ? insV : NEG;
    if (delX >= insX) {
      // Deletion: from (delV, delV - (k - 1)), one old line, then its snake.
      const endX = delV + 1;
      const endY = delV - (k - 1);
      while (x > endX && y > endY) {
        ops.push(KEEP);
        x--;
        y--;
      }
      ops.push(DELETE);
      x--;
    } else {
      // Insertion: from (insV, insV - (k + 1)), one new line, then its snake.
      const endX = insV;
      const endY = insV - (k + 1) + 1;
      while (x > endX && y > endY) {
        ops.push(KEEP);
        x--;
        y--;
      }
      ops.push(INSERT);
      y--;
    }
  }
  // The d = 0 snake back to (0, 0).
  while (x > 0) {
    ops.push(KEEP);
    x--;
    y--;
  }
  ops.reverse();
  return ops;
}

/** A line as the patch writes it: its op, the line, a newline, and "%" on a line of its own when it had none. */
function written(op, line) {
  return line.endsWith('\n') ? `${op}${line}` : `${op}${line}\n%\n`;
}

/** makefun-diff 1.0.0's answer for one case's input. */
export function diffPatch(input) {
  if (input === null || typeof input !== 'object' || typeof input.old !== 'string' || typeof input.new !== 'string') {
    throw new TypeError('makefun-diff: the input is { old, new }, two strings');
  }
  const aLines = tokenize(input.old);
  const bLines = tokenize(input.new);
  const n = aLines.length;
  const m = bLines.length;

  // Intern lines: equal lines share one id, so the search compares integers.
  const ids = new Map();
  const a = new Int32Array(n);
  const b = new Int32Array(m);
  let next = 0;
  for (let i = 0; i < n; i++) {
    let id = ids.get(aLines[i]);
    if (id === undefined) {
      id = next++;
      ids.set(aLines[i], id);
    }
    a[i] = id;
  }
  for (let i = 0; i < m; i++) {
    let id = ids.get(bLines[i]);
    if (id === undefined) {
      id = next++;
      ids.set(bLines[i], id);
    }
    b[i] = id;
  }

  // The common prefix, then the common suffix of what is left.
  let prefix = 0;
  while (prefix < n && prefix < m && a[prefix] === b[prefix]) prefix++;
  let suffix = 0;
  while (suffix < n - prefix && suffix < m - prefix && a[n - 1 - suffix] === b[m - 1 - suffix]) suffix++;

  // One op list: prefix keeps, the middle script, suffix keeps.
  const ops = [];
  for (let i = 0; i < prefix; i++) ops.push(KEEP);
  const mid = myersOps(a.subarray(prefix, n - suffix), b.subarray(prefix, m - suffix));
  for (const op of mid) ops.push(op);
  for (let i = 0; i < suffix; i++) ops.push(KEEP);

  // The change runs: each a stretch of deletions and insertions between two kept lines.
  const changes = [];
  let o = 0;
  let p = 0;
  let deleted = 0;
  let inserted = 0;
  let i = 0;
  while (i < ops.length) {
    const op = ops[i];
    if (op === KEEP) {
      o++;
      p++;
      i++;
      continue;
    }
    let dels = 0;
    let ins = 0;
    while (i < ops.length && ops[i] !== KEEP) {
      if (ops[i] === DELETE) {
        dels++;
        o++;
        deleted++;
      } else {
        ins++;
        p++;
        inserted++;
      }
      i++;
    }
    changes.push({ o: o - dels, p: p - ins, dels, ins });
  }

  // The hunks: change runs at most 6 kept lines apart share one.
  const hunks = [];
  for (const c of changes) {
    const h = hunks.at(-1);
    const prev = h?.at(-1);
    if (prev !== undefined && c.o - (prev.o + prev.dels) <= 6) h.push(c);
    else hunks.push([c]);
  }

  const out = [`makefun-diff/1 old=${n} new=${m} hunks=${hunks.length} deleted=${deleted} inserted=${inserted}\n`];
  for (const h of hunks) {
    const first = h[0];
    const last = h.at(-1);
    const oldStart = Math.max(0, first.o - 3);
    const newStart = first.p - (first.o - oldStart);
    const after = Math.min(3, n - (last.o + last.dels));
    const oldEnd = last.o + last.dels + after;
    const newEnd = last.p + last.ins + after;
    out.push(`@ ${oldStart + 1} ${oldEnd - oldStart} ${newStart + 1} ${newEnd - newStart}\n`);
    let at = oldStart;
    for (const c of h) {
      for (; at < c.o; at++) out.push(written('=', aLines[at]));
      for (let j = 0; j < c.dels; j++) out.push(written('-', aLines[c.o + j]));
      for (let j = 0; j < c.ins; j++) out.push(written('+', bLines[c.p + j]));
      at = c.o + c.dels;
    }
    for (; at < oldEnd; at++) out.push(written('=', aLines[at]));
  }
  return out.join('');
}

/** The entrypoint's run: the patch of one case's input. */
export function run(input) {
  return diffPatch(input);
}
