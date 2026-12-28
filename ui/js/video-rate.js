// The media element has no frame-rate property. Inspect a bounded prefix of
// the container, including the movie header after mdat in non-streaming MP4s.
// If the file is variable-rate, truncated or unfamiliar, leave the rate unset.
const LIMIT = 65536;

function webm(bytes) {
  function integer(start, size) {
    let result = 0;
    for (let i = start; i < start + size; i++) result = result * 256 + bytes[i];
    return result;
  }
  function* elements(start, end) {
    for (let i = start; i < end && bytes[i];) {
      const width = Math.clz32(bytes[i]) - 23;
      const type = integer(i, width);
      i += width;
      if (!bytes[i]) return;
      const length = Math.clz32(bytes[i]) - 23;
      const size = integer(i, length) - 2 ** (length * 7);
      i += length;
      if (!(size >= 0)) return;
      yield { type, start: i, end: Math.min(i + size, end) };
      i += size;
    }
  }
  for (const segment of elements(0, bytes.length)) {
    if (segment.type !== 0x18538067) continue;
    for (const tracks of elements(segment.start, segment.end)) {
      if (tracks.type !== 0x1654ae6b) continue;
      for (const entry of elements(tracks.start, tracks.end)) {
        if (entry.type !== 0xae) continue;
        let video, duration;
        for (const field of elements(entry.start, entry.end)) {
          if (field.type === 0x83) video = bytes[field.start] === 1;
          if (field.type === 0x23e383) duration = integer(field.start, field.end - field.start);
        }
        if (video && duration) return Math.round(1e12 / duration) / 1000;
      }
    }
  }
  return null;
}

function movie(bytes) {
  const view = new DataView(bytes.buffer);
  function* boxes(start, end) {
    for (let i = start; i + 8 <= end;) {
      const size = view.getUint32(i);
      if (size < 8) return;
      yield { type: String.fromCharCode(...bytes.subarray(i + 4, i + 8)),
        start: i + 8, end: Math.min(i + size, end), next: i + size };
      i += size;
    }
  }
  function child(parent, type) {
    if (parent) return [...boxes(parent.start, parent.end)].find(box => box.type === type);
  }
  for (const box of boxes(0, bytes.length)) {
    if (box.type === 'mdat' && box.next >= bytes.length) return { offset: box.next };
    if (box.type !== 'moov') continue;
    for (const track of boxes(box.start, box.end)) {
      if (track.type !== 'trak') continue;
      const media = child(track, 'mdia');
      const header = child(media, 'mdhd');
      const handler = child(media, 'hdlr');
      const timing = child(child(child(media, 'minf'), 'stbl'), 'stts');
      if (!header || !handler || !timing || view.getUint32(handler.start + 8) !== 0x76696465) continue; // vide
      if (view.getUint32(timing.start + 4) !== 1) return {};
      const scale = view.getUint32(header.start + (bytes[header.start] ? 20 : 12));
      return { rate: scale / view.getUint32(timing.start + 12) };
    }
  }
  return {};
}

async function prefix(response) {
  if (response.status !== 206 && !(Number(response.headers.get('content-length')) > 0
      && Number(response.headers.get('content-length')) <= LIMIT)) {
    response.body?.cancel();
    return null;
  }
  return new Uint8Array(await response.arrayBuffer());
}

export const headerEnd = LIMIT - 1;
export async function sourceRate(response, url, signal) {
  const bytes = await prefix(response);
  if (!bytes) return null;
  if (bytes[0] === 0x1a) return webm(bytes);
  const { rate, offset } = movie(bytes);
  if (!offset || offset >= Number(response.headers.get('content-range')?.split('/')[1])) return rate;
  const tail = await fetch(url, { signal, headers: { Range: `bytes=${offset}-${offset + headerEnd}` } });
  const more = await prefix(tail);
  return more && movie(more).rate;
}
