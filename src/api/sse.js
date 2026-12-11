import { readStreamChunk } from './abort.js';

/**
 * Server-sent events reader for streamed routes (PERF-FIX-ASK-STREAM-1).
 *
 * Reads a fetch `Response` body and yields `{ event, data }` per frame: `event:` names the frame (`message` when
 * absent), `data:` lines are joined with newlines and parsed as JSON, comment lines (`:`) are skipped.
 *
 * @param {Response} response - An open response whose body is a `ReadableStream`.
 * @param {AbortSignal} [signal] - Caller cancellation signal.
 * @returns {AsyncGenerator<{event: string, data: any}>}
 */
export async function* readEvents(response, signal) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let event = 'message';
  let data = [];
  try {
    for (;;) {
      const { value, done } = await readStreamChunk(reader, signal);
      buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
      let newline;
      while ((newline = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, newline).replace(/\r$/, '');
        buffer = buffer.slice(newline + 1);
        if (line === '') {
          if (data.length) yield { event, data: JSON.parse(data.join('\n')) };
          event = 'message';
          data = [];
        } else if (!line.startsWith(':')) {
          const colon = line.indexOf(':');
          const field = colon < 0 ? line : line.slice(0, colon);
          let text = colon < 0 ? '' : line.slice(colon + 1);
          if (text.startsWith(' ')) text = text.slice(1);
          if (field === 'event') event = text;
          else if (field === 'data') data.push(text);
        }
      }
      if (done) break;
    }
    if (data.length) yield { event, data: JSON.parse(data.join('\n')) };
  } finally {
    reader.releaseLock?.();
  }
}
