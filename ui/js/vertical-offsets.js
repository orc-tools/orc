// Turn starts and row bottoms follow document order. Read only the offsets
// needed now, since expanding a tool or loading a picture changes heights.
export function firstOffsetAfter(rows, threshold, offsetOf) {
  let lo = 0;
  let hi = rows.length;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    // A hidden row has no offset. Probe the last measured row in this
    // half so an empty stretch cannot discard a visible row before it.
    let probe = mid;
    let offset = offsetOf(rows[probe]);
    while (offset == null && probe > lo) offset = offsetOf(rows[--probe]);
    if (offset == null || offset <= threshold) lo = mid + 1;
    else hi = probe;
  }
  return lo;
}
