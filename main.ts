// Fastest Top-10 Word Frequency Sprint in Node (make.fun bounty entry).
//
// Input contract (from the kit RULES): the only file in the input directory
// holds ASCII text made of lowercase words (a-z) separated by whitespace
// (space, tab, LF, CR; runs allowed, possibly at either end, possibly no
// trailing whitespace). Output: the ten most frequent words, one per line as
// "word count", highest count first, ties in ascending lexicographic byte
// order; fewer than ten distinct words -> all of them.
//
// Strategy, tuned by benchmarking variants on the practice test and on
// synthetic texts shaped like the hidden ones (many distinct words, all
// tied, very few distinct, long words, prose-like):
// - Read the file once into a Buffer and scan its bytes a single time,
//   hashing each word as it is scanned. No string is allocated per
//   occurrence (a split/match + Map version measured ~3x slower).
// - Count in a custom open-addressing hash table held in typed arrays,
//   pre-sized from the input length so the common case never rehashes.
// - A word of at most 10 letters is also packed base-32 into a double
//   (digits 1..26, padded with zero digits to 10 places). The packed value
//   is an exact encoding of the word, so a probe hit for a short word is
//   confirmed by one numeric comparison, and numeric order of packed
//   values is exactly lexicographic order (a prefix word pads with zeros
//   and so comes first), which makes tie-breaking cheap. Longer words are
//   confirmed by comparing the actual bytes (native memcmp past 32), so
//   hash collisions can never merge distinct words.
// - Select the top ten in one pass over the distinct slots, keeping a
//   small sorted list; the distinct words are never fully sorted, and most
//   candidates are rejected by the count check alone.

const fs = require('fs');

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const name = fs.readdirSync(inDir)[0];
const buf = fs.readFileSync(inDir + '/' + name);
const bytes = new Uint8Array(buf.buffer, buf.byteOffset, buf.length);
const n = buf.length;

// Powers of 32, for padding a packed word to 10 base-32 digits.
const POW32 = [1, 32, 1024, 32768, 1048576, 33554432, 1073741824,
  34359738368, 1099511627776, 35184372088832, 1125899906842624];

// Hash table state. counts[idx] === 0 marks an empty slot. The table is
// pre-sized to the input (distinct words are at most about n/8 in these
// tests) and still grows if the load passes 0.7. dlist holds the occupied
// slot indices in insertion order, for the final selection pass.
let cap = 16384;
while (cap * 8 < n && cap < 131072) cap *= 2;
if (n < 16384) cap = 1024;
let mask = cap - 1;
let hashes = new Int32Array(cap);
let starts = new Int32Array(cap);
let lens = new Int32Array(cap);
let counts = new Int32Array(cap);
let packs = new Float64Array(cap);
let dlist = new Int32Array(cap);
let distinct = 0;
let dcount = 0;

let i = 0;
while (i < n) {
  // Skip whitespace: every separator byte is below 'a' (97), every word
  // byte is 97..122, and no other byte occurs in the input.
  while (i < n && bytes[i] < 97) i++;
  if (i >= n) break;
  const start = i;
  let h = 0;
  let pack = 0;
  while (i < n) {
    const b = bytes[i];
    if (b < 97) break;
    h = Math.imul(h ^ b, 0x9e3779b1);
    if (i - start < 10) pack = pack * 32 + (b - 96);
    i++;
  }
  const len = i - start;
  // Finalizer so the low bits used for the slot index are well mixed.
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  if (len <= 10) pack *= POW32[10 - len];

  let idx = h & mask;
  for (;;) {
    const c = counts[idx];
    if (c === 0) {
      hashes[idx] = h;
      starts[idx] = start;
      lens[idx] = len;
      counts[idx] = 1;
      packs[idx] = pack;
      dlist[dcount++] = idx;
      if (++distinct * 10 > cap * 7) {
        // Grow: reinsert every occupied slot into a table twice the size.
        const oh = hashes, os = starts, ol = lens, oc = counts, op = packs;
        const ocap = cap;
        cap *= 2;
        mask = cap - 1;
        hashes = new Int32Array(cap);
        starts = new Int32Array(cap);
        lens = new Int32Array(cap);
        counts = new Int32Array(cap);
        packs = new Float64Array(cap);
        dlist = new Int32Array(cap);
        dcount = 0;
        for (let s = 0; s < ocap; s++) {
          const cc = oc[s];
          if (cc === 0) continue;
          const hh = oh[s];
          let id2 = hh & mask;
          while (counts[id2] !== 0) id2 = (id2 + 1) & mask;
          hashes[id2] = hh;
          starts[id2] = os[s];
          lens[id2] = ol[s];
          counts[id2] = cc;
          packs[id2] = op[s];
          dlist[dcount++] = id2;
        }
      }
      break;
    }
    let same = false;
    if (len <= 10) {
      // The packed value encodes the whole word exactly.
      same = packs[idx] === pack;
    } else if (hashes[idx] === h && lens[idx] === len) {
      const s = starts[idx];
      if (len > 32) {
        same = buf.compare(buf, start, start + len, s, s + len) === 0;
      } else {
        let j = 0;
        while (j < len && bytes[s + j] === bytes[start + j]) j++;
        same = j === len;
      }
    }
    if (same) {
      counts[idx] = c + 1;
      break;
    }
    idx = (idx + 1) & mask;
  }
}

// Lexicographic byte comparison of the words in slots a and b: negative if
// a's word comes first, positive if b's does. Distinct slots never hold
// equal words. For two short words the padded packed values compare in
// exactly this order; otherwise compare bytes, a prefix word first.
function wordCmp(a, b) {
  if (lens[a] <= 10 && lens[b] <= 10) return packs[a] < packs[b] ? -1 : 1;
  const sa = starts[a];
  const sb = starts[b];
  const la = lens[a];
  const lb = lens[b];
  const m = la < lb ? la : lb;
  if (m > 32) {
    const r = buf.compare(buf, sb, sb + m, sa, sa + m);
    if (r !== 0) return r;
  } else {
    for (let j = 0; j < m; j++) {
      const d = bytes[sa + j] - bytes[sb + j];
      if (d !== 0) return d;
    }
  }
  return la - lb;
}

// Select the top ten: one pass over the distinct slots, maintaining top[]
// sorted by count descending, then word ascending.
const top = [];
for (let q = 0; q < dcount; q++) {
  const s = dlist[q];
  const c = counts[s];
  if (top.length === 10) {
    const worst = top[9];
    const wc = counts[worst];
    if (c < wc) continue;
    if (c === wc && wordCmp(s, worst) > 0) continue;
  }
  let pos = top.length;
  while (pos > 0) {
    const t = top[pos - 1];
    const tc = counts[t];
    if (tc > c) break;
    if (tc === c && wordCmp(t, s) < 0) break;
    pos--;
  }
  top.splice(pos, 0, s);
  if (top.length > 10) top.length = 10;
}

let out = '';
for (let k = 0; k < top.length; k++) {
  const s = top[k];
  out += buf.toString('latin1', starts[s], starts[s] + lens[s]) + ' ' + counts[s] + '\n';
}

const outName = name.endsWith('.in') ? name.slice(0, -3) + '.out' : name + '.out';
fs.writeFileSync(outDir + '/' + outName, out);
