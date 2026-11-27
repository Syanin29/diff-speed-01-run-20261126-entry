// diff-speed entry v3 — my own implementation of makefun-diff 1.0.0's rule, written from
// RULES.txt / competition.yaml (never copied from jsdiff, diff-fast or any public diff library).
//
// v1 proved the shape (V-array Myers over interned line ids with a flat trace reproduces
// makefun-diff byte for byte); v2 made the hot loop cheaper (reused trace scratch, sentinel
// ends so the snake needs no bounds checks, each V[d-1] value read once). v3 only tightens
// the same loop further: the interior k-loop runs two diagonals per iteration, and the
// backtrack builds its runs in flat typed arrays instead of one heap object per op.
// The rule is unchanged: deletion wins a tie, no edge diagonal is pruned, every snake
// follows equal lines as far as it goes.

const KEEP = 0;
const DEL = 1;
const INS = 2;

/** Scratch trace buffer, reused across run() calls; only the region a call writes is read. */
let traceBuf = new Int32Array(1 << 24);
let traceCap = 1 << 24;

/** Line ids of a text: split on '\n' only; the last line, when it has no '\n', gets a
 *  negated id so "foo" (no newline) never equals "foo\n". Shared intern map per run(). */
function lineIds(text, intern) {
  const parts = text.split('\n');
  const last = parts.length - 1;
  const bare = parts[last] !== '';
  const n = bare ? parts.length : last;
  const ids = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const s = parts[i];
    let id = intern.get(s);
    if (id === undefined) {
      id = intern.size;
      intern.set(s, id);
    }
    ids[i] = id;
  }
  if (bare) ids[n - 1] = ~ids[n - 1];
  return { ids, parts, n, bare };
}

/**
 * The edit runs of the middle slice (a[pre..n-suf), b[pre..m-suf)), as flat arrays
 * { kinds, counts, n }. Replicates makefun-diff's greedy Myers exactly: for d = 0, 1, ...
 * and k = -d..d step 2, the furthest point on k is the deletion from k-1 or the insertion
 * from k+1, whichever reaches further into a (deletion on a tie), when the move stays
 * inside the texts; then the snake over equal lines. The first (d, k) to reach both ends
 * is the script. K is the intern map's size, so -(K+1) / -(K+2) are sentinel ids no real
 * line can hold.
 */
function editRuns(a, b, pre, n, suf, m, K) {
  const N = n - pre - suf;
  const M = m - pre - suf;
  if (N === 0 && M === 0) return { kinds: new Int32Array(0), counts: new Int32Array(0), n: 0 };
  if (N === 0) return { kinds: new Int32Array([INS]), counts: new Int32Array([M]), n: 1 };
  if (M === 0) return { kinds: new Int32Array([DEL]), counts: new Int32Array([N]), n: 1 };

  // The middle slices, each with its own sentinel past its end so the snake loop
  // (aa[xx+1] === bb[yy+1]) can run with no bounds checks and still stop at the end.
  const aa = new Int32Array(N + 1);
  aa.set(a.subarray(pre, n - suf));
  aa[N] = -(K + 1);
  const bb = new Int32Array(M + 1);
  bb.set(b.subarray(pre, m - suf));
  bb[M] = -(K + 2);

  // Trace: one Int32 slice per depth d, slice d holding V[d][k] for k = -d..d step 2 at
  // index k + d within its slice. A value of -2 means that diagonal was unreachable at
  // that depth; valid old positions are -1..N-1.
  const UNREACH = -2;
  let T = traceBuf;
  const off = [0];
  let pos = 0;
  const ensure = (need) => {
    if (pos + need <= traceCap) return;
    let nc = traceCap;
    while (pos + need > nc) nc *= 2;
    const nt = new Int32Array(nc);
    nt.set(T.subarray(0, pos));
    T = nt;
    traceBuf = nt;
    traceCap = nc;
  };

  // Depth 0: the snake from (-1, -1).
  ensure(1);
  pos = 1;
  let x = -1;
  let y = -1;
  while (aa[x + 1] === bb[y + 1]) {
    x++;
    y++;
  }
  T[0] = x;
  let D = 0;
  let kFinal = 0;
  let done = x + 1 >= N && y + 1 >= M;
  let xx = 0;
  let yy = 0;

  for (let d = 1; !done; d++) {
    const oPrev = off[d - 1];
    const dPrev = d - 1;
    const bPrev = oPrev + dPrev;
    const len = 2 * d + 1;
    ensure(len);
    off[d] = pos;
    const oCur = pos;
    pos += len;
    const bCur = oCur + d;

    // Edge k = -d: insertion only, from V[d-1][-(d-1)].
    let v = T[bPrev - d + 1];
    if (v > UNREACH && v + d < M) {
      xx = v;
      yy = v + d;
      while (aa[xx + 1] === bb[yy + 1]) {
        xx++;
        yy++;
      }
      T[bCur - d] = xx;
      if (xx + 1 >= N && yy + 1 >= M) {
        D = d;
        kFinal = -d;
        done = true;
        break;
      }
    } else {
      T[bCur - d] = UNREACH;
    }

    // Interior k = -d+2 .. d-2, two diagonals per iteration. vDel is carried — the
    // insertion candidate of k is the deletion candidate of k+2, so each V[d-1] value
    // is read once.
    let vDel = v;
    for (let k = -d + 2; k <= d - 2; k += 4) {
      const vIns0 = T[bPrev + k + 1];
      // Cell k, candidates (vDel, vIns0).
      {
        let byDel = UNREACH;
        let byIns = UNREACH;
        if (vDel > UNREACH && vDel + 1 < N) byDel = vDel + 1;
        if (vIns0 > UNREACH && vIns0 - k < M) byIns = vIns0;
        if (byDel !== UNREACH || byIns !== UNREACH) {
          xx = byDel >= byIns ? byDel : byIns;
          yy = xx - k;
          while (aa[xx + 1] === bb[yy + 1]) {
            xx++;
            yy++;
          }
          T[bCur + k] = xx;
          if (xx + 1 >= N && yy + 1 >= M) {
            D = d;
            kFinal = k;
            done = true;
          }
        } else {
          T[bCur + k] = UNREACH;
        }
      }
      if (done) break;
      const k2 = k + 2;
      if (k2 > d - 2) {
        vDel = vIns0;
        break;
      }
      const vIns1 = T[bPrev + k2 + 1];
      // Cell k2, candidates (vIns0, vIns1).
      {
        let byDel = UNREACH;
        let byIns = UNREACH;
        if (vIns0 > UNREACH && vIns0 + 1 < N) byDel = vIns0 + 1;
        if (vIns1 > UNREACH && vIns1 - k2 < M) byIns = vIns1;
        if (byDel !== UNREACH || byIns !== UNREACH) {
          xx = byDel >= byIns ? byDel : byIns;
          yy = xx - k2;
          while (aa[xx + 1] === bb[yy + 1]) {
            xx++;
            yy++;
          }
          T[bCur + k2] = xx;
          if (xx + 1 >= N && yy + 1 >= M) {
            D = d;
            kFinal = k2;
            done = true;
          }
        } else {
          T[bCur + k2] = UNREACH;
        }
      }
      if (done) break;
      vDel = vIns1;
    }
    if (done) break;

    // Edge k = d: deletion only, from V[d-1][d-1] (the carried vDel).
    if (vDel > UNREACH && vDel + 1 < N) {
      xx = vDel + 1;
      yy = xx - d;
      while (aa[xx + 1] === bb[yy + 1]) {
        xx++;
        yy++;
      }
      T[bCur + d] = xx;
      if (xx + 1 >= N && yy + 1 >= M) {
        D = d;
        kFinal = d;
        done = true;
      }
    } else {
      T[bCur + d] = UNREACH;
    }
  }
  if (!done) throw new Error('makefun-diff: the search ended without reaching both ends');

  // Backtrack from (D, kFinal): undo each depth's edit, then its snake, to the start.
  // Ops collected in reverse into flat arrays (kind, count), then merged forward.
  const maxOps = 2 * D + 2;
  const rk = new Int32Array(maxOps);
  const rc = new Int32Array(maxOps);
  let rn = 0;
  let d = D;
  let k = kFinal;
  x = T[off[D] + kFinal + D];
  while (d > 0) {
    const oPrev = off[d - 1];
    const dPrev = d - 1;
    let byDel = UNREACH;
    let byIns = UNREACH;
    if (k > -d) {
      const v = T[oPrev + (k - 1) + dPrev];
      if (v > UNREACH && v + 1 < N) byDel = v + 1;
    }
    if (k < d) {
      const v = T[oPrev + (k + 1) + dPrev];
      if (v > UNREACH && v - k < M) byIns = v;
    }
    let kind;
    let x0;
    let kPrev;
    if (byDel >= byIns) {
      kind = DEL;
      x0 = byDel;
      kPrev = k - 1;
    } else {
      kind = INS;
      x0 = byIns;
      kPrev = k + 1;
    }
    const snake = x - x0;
    if (snake > 0) {
      rk[rn] = KEEP;
      rc[rn] = snake;
      rn++;
    }
    rk[rn] = kind;
    rc[rn] = 1;
    rn++;
    d--;
    k = kPrev;
    x = T[off[d] + k + d];
  }
  if (x >= 0) {
    rk[rn] = KEEP;
    rc[rn] = x + 1;
    rn++;
  }

  // Forward order, merging runs of one kind (as addToPath merges them).
  const runK = new Int32Array(rn);
  const runC = new Int32Array(rn);
  let runN = 0;
  for (let i = rn - 1; i >= 0; i--) {
    const kind = rk[i];
    const count = rc[i];
    if (runN > 0 && runK[runN - 1] === kind) runC[runN - 1] += count;
    else {
      runK[runN] = kind;
      runC[runN] = count;
      runN++;
    }
  }
  return { kinds: runK, counts: runC, n: runN };
}

/** One line as the patch writes it: op + line, a newline, and "%" when it had none. */
function written(out, op, parts, i, n, bare) {
  if (i === n - 1 && bare) out.push(op, parts[i], '\n%\n');
  else out.push(op, parts[i], '\n');
}

/** makefun-diff 1.0.0's answer for one case's input. */
export function run(input) {
  if (input === null || typeof input !== 'object' || typeof input.old !== 'string' || typeof input.new !== 'string') {
    throw new TypeError('makefun-diff: the input is { old, new }, two strings');
  }
  const intern = new Map();
  const A = lineIds(input.old, intern);
  const B = lineIds(input.new, intern);
  const a = A.ids;
  const b = B.ids;
  const n = A.n;
  const m = B.n;
  const K = intern.size;

  // The common prefix, then the common suffix of what is left.
  let prefix = 0;
  while (prefix < n && prefix < m && a[prefix] === b[prefix]) prefix++;
  let suffix = 0;
  while (suffix < n - prefix && suffix < m - prefix && a[n - 1 - suffix] === b[m - 1 - suffix]) suffix++;

  // The full run list: prefix KEEP, the middle slice's runs, suffix KEEP, adjacent
  // runs of one kind merged.
  const mid = editRuns(a, b, prefix, n, suffix, m, K);
  const fK = new Int32Array(mid.n + 2);
  const fC = new Int32Array(mid.n + 2);
  let fN = 0;
  const pushRun = (kind, count) => {
    if (count <= 0) return;
    if (fN > 0 && fK[fN - 1] === kind) fC[fN - 1] += count;
    else {
      fK[fN] = kind;
      fC[fN] = count;
      fN++;
    }
  };
  pushRun(KEEP, prefix);
  for (let i = 0; i < mid.n; i++) pushRun(mid.kinds[i], mid.counts[i]);
  pushRun(KEEP, suffix);

  // The change runs: each a stretch of deletions and insertions between two kept lines.
  const changes = [];
  let o = 0;
  let p = 0;
  let deleted = 0;
  let inserted = 0;
  for (let i = 0; i < fN; i++) {
    const kind = fK[i];
    const count = fC[i];
    if (kind === KEEP) {
      o += count;
      p += count;
      continue;
    }
    let c = changes[changes.length - 1];
    if (c === undefined || c.o + c.dels !== o || c.p + c.ins !== p) {
      c = { o, p, dels: 0, ins: 0 };
      changes.push(c);
    }
    if (kind === DEL) {
      c.dels += count;
      o += count;
      deleted += count;
    } else {
      c.ins += count;
      p += count;
      inserted += count;
    }
  }

  // The hunks: change runs at most 6 kept lines apart share one.
  const CONTEXT = 3;
  const hunks = [];
  for (const c of changes) {
    const h = hunks[hunks.length - 1];
    const prev = h !== undefined ? h[h.length - 1] : undefined;
    if (prev !== undefined && c.o - (prev.o + prev.dels) <= 2 * CONTEXT) h.push(c);
    else hunks.push([c]);
  }

  const out = [`makefun-diff/1 old=${n} new=${m} hunks=${hunks.length} deleted=${deleted} inserted=${inserted}\n`];
  for (const h of hunks) {
    const first = h[0];
    const last = h[h.length - 1];
    const oldStart = Math.max(0, first.o - CONTEXT);
    const newStart = first.p - (first.o - oldStart);
    const after = Math.min(CONTEXT, n - (last.o + last.dels));
    const oldEnd = last.o + last.dels + after;
    const newEnd = last.p + last.ins + after;
    out.push(`@ ${oldStart + 1} ${oldEnd - oldStart} ${newStart + 1} ${newEnd - newStart}\n`);
    let at = oldStart;
    for (const c of h) {
      for (; at < c.o; at++) written(out, '=', A.parts, at, n, A.bare);
      for (let i = 0; i < c.dels; i++) written(out, '-', A.parts, c.o + i, n, A.bare);
      for (let i = 0; i < c.ins; i++) written(out, '+', B.parts, c.p + i, m, B.bare);
      at = c.o + c.dels;
    }
    for (; at < oldEnd; at++) written(out, '=', A.parts, at, n, A.bare);
  }
  return out.join('');
}
