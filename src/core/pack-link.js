const prefix = '#exam=v1.';
const maxEncodedLength = 256 * 1024;
const maxPackBytes = 5 * 1024 * 1024;

export async function createPackLink(pack, baseUrl) {
  if (!globalThis.CompressionStream) throw new Error('This browser cannot create exam links. Export JSON instead.');
  const questions = pack.questions.map(({ sourceBindings, ...question }) => question);
  const bytes = new TextEncoder().encode(JSON.stringify({ ...pack, questions }));
  if (bytes.length > maxPackBytes) throw new Error('This pack is too large for an exam link. Export JSON instead.');
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'));
  const compressed = new Uint8Array(await new Response(stream).arrayBuffer());
  let binary = '';
  for (let i = 0; i < compressed.length; i += 8192) {
    binary += String.fromCharCode(...compressed.subarray(i, i + 8192));
  }
  const payload = btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
  if (payload.length > maxEncodedLength) throw new Error('This pack is too large for an exam link. Export JSON instead.');
  const url = new URL(baseUrl);
  url.hash = prefix + payload;
  return url.href;
}

export async function readPackLink(hash) {
  if (!hash.startsWith('#exam=')) return null;
  if (!hash.startsWith(prefix)) throw new Error('Unsupported exam link version.');
  const payload = hash.slice(prefix.length);
  if (payload.length > maxEncodedLength) throw new Error('This exam link is too large.');
  if (!globalThis.DecompressionStream) throw new Error('This browser cannot open exam links. Ask for the JSON pack.');

  let reader;
  let text = '';
  const decoder = new TextDecoder('utf-8', { fatal: true });
  try {
    if (!/^[A-Za-z0-9_-]+$/.test(payload)) throw new Error('Invalid encoding');
    const binary = atob(payload.replaceAll('-', '+').replaceAll('_', '/'));
    const bytes = Uint8Array.from(binary, character => character.charCodeAt(0));
    reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > maxPackBytes) {
        await reader.cancel();
        throw new RangeError('This exam pack is too large.');
      }
      text += decoder.decode(value, { stream: true });
    }
    return JSON.parse(text + decoder.decode());
  } catch (error) {
    if (error instanceof RangeError) throw error;
    throw new Error('Invalid or incomplete exam link.', { cause: error });
  } finally {
    reader?.releaseLock();
  }
}
