# Fastest Top-10 Word Frequency Sprint in Node

[![Bounty](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636?utm_source=github&utm_medium=readme&utm_campaign=bounty)
[![Rank](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/arsalive-dot/fastest-top10-word-frequency/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=bounty)
[![Reward](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/arsalive-dot/fastest-top10-word-frequency/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636?utm_source=github&utm_medium=readme&utm_campaign=bounty)

Entry for the make.fun bounty "Fastest Top-10 Word Frequency Sprint in
Node": find the ten most frequent words in a text of lowercase words
separated by whitespace, highest count first, ties in ascending
lexicographic order, and write them as `word count`, one per line.

## How it works

`main.ts` (plain JavaScript, run as `node main.ts` on Node 22) reads the
only file in the input directory (`MAKEFUN_INPUT_DIR`, falling back to
`/input`) and writes the answer to the matching `.out` file in the output
directory (`MAKEFUN_OUTPUT_DIR`, falling back to `/output`).

The file is scanned once as bytes. Each word is hashed while it is
scanned and counted in a custom open-addressing hash table held in typed
arrays, pre-sized from the input length so the common case never
rehashes — no string is allocated per word occurrence. A word of at most
10 letters is also packed base-32 into a double (digits 1–26, zero-padded
to 10 places): the packed value encodes the word exactly, so probe hits
for short words are confirmed by one numeric comparison, and numeric
order of packed values is exactly lexicographic order, which makes
tie-breaking cheap. Longer words are confirmed by comparing the actual
bytes (native memcmp past 32 letters), so hash collisions can never merge
distinct words. The top ten are then selected in one pass over the
distinct words, keeping a small sorted list; the distinct words are never
fully sorted.

Variants (split/match + `Map`, `Object.create(null)`, deriving the slot
hash from the packed word, different table sizes and load factors) were
benchmarked on the practice test and on synthetic texts shaped like the
hidden ones — many distinct words, all tied, very few distinct, long
words sharing prefixes, prose-like frequencies. The shipped design was
the most consistent across all of them, roughly 3× faster than the
split + `Map` approach locally.

## Verification

- All four public examples from the kit (`ex1-brief`, `ex2-edges`,
  `ex3-few`, `p1-practice`) match the reference outputs exactly.
- Edge cases cross-checked against a brute-force implementation: empty
  input, whitespace only, no trailing newline, the word `constructor`,
  ties at the 10th place, prefix ties (`ab`, `aba`, `abaa`, …), mixed
  whitespace (tabs, CRLF, lone CR, runs), 3,000-letter words sharing a
  2,999-letter prefix, counts past 65,535 and up to 131,074, plus 30
  randomized texts.
- Three runs on the practice input produce byte-identical output.

## License

MIT — see [LICENSE](LICENSE).
