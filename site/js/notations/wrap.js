// A long chain of blocks gives a strip tens of times wider than high, which cannot be read when it is fitted to the screen.
// Past MAX_STRIP the ranks are cut into bands laid one under another, and every second band runs backwards (a snake), so the last block
// of a band sits next to the first block of the next one and the link between them stays short.
export const MAX_STRIP = 2000;
export const MAX_RATIO = 4;
export const BAND_GAP = 72;

const aspectOf = (a, b) => Math.max(a, b) / Math.max(1, Math.min(a, b));

// The number of bands for a strip of the given length along the main axis and the given breadth across it.
export const bandCount = (length, breadth, ranks) => {
  if (length <= MAX_STRIP || aspectOf(length, breadth) <= MAX_RATIO) return 1;
  let best = 1;
  let bestAspect = aspectOf(length, breadth);
  for (let k = 2; k <= ranks; k++) {
    const aspect = aspectOf(length / k, breadth * k + BAND_GAP * (k - 1));
    if (aspect < bestAspect) {
      best = k;
      bestAspect = aspect;
    }
  }
  return best;
};

// ranks: [{ at, span }] sorted along the main axis (at = centre, span = size). Returns for every rank { main, band }, the length of the
// longest band and the number of bands. A band is odd when it runs backwards.
export const wrapRanks = (ranks, breadth) => {
  const first = ranks[0] ? ranks[0].at - ranks[0].span / 2 : 0;
  const last = ranks.length ? ranks[ranks.length - 1].at + ranks[ranks.length - 1].span / 2 : 0;
  const length = last - first;
  const bands = bandCount(length, breadth, ranks.length);
  const step = length / bands;
  const band = ranks.map((rank) => Math.min(bands - 1, Math.floor((rank.at - first) / step)));
  const from = [];
  const to = [];
  ranks.forEach((rank, i) => {
    from[band[i]] = Math.min(from[band[i]] ?? Infinity, rank.at - rank.span / 2);
    to[band[i]] = Math.max(to[band[i]] ?? -Infinity, rank.at + rank.span / 2);
  });
  const starts = band.map((b) => from[b]);
  const longest = Math.max(...band.map((b) => to[b] - from[b]), 0);
  return {
    bands,
    length: longest,
    place: ranks.map((rank, i) => {
      const relative = rank.at - starts[i];
      return { band: band[i], main: band[i] % 2 ? longest - relative : relative };
    }),
  };
};
