/**
 * Reads the records of `{"meta": …, "data": {"<key>": {…}, …}}` one at a time. MTGJSON's files are larger than
 * the longest text Node can hold, so they cannot be parsed as a whole. Works on bytes: outside of texts JSON is
 * plain ASCII.
 */
export async function* readRecords(chunks: AsyncIterable<Uint8Array>): AsyncGenerator<[key: string, record: unknown]> {
  const QUOTE = 34, BACKSLASH = 92, OPEN = 123, CLOSE = 125, OPEN_LIST = 91, CLOSE_LIST = 93;
  let depth = 0;
  let isText = false;
  let isEscaped = false;
  /** Where the text or record that may be needed starts, in `held`. */
  let held: Uint8Array = new Uint8Array(0);
  let start = -1;
  let key = '';
  let inData = false;

  for await (const chunk of chunks) {
    const offset = start < 0 ? 0 : held.length - start;
    const bytes: Uint8Array = start < 0 ? chunk : Buffer.concat([held.subarray(start), chunk]);
    held = bytes;
    if (start >= 0) start = 0;
    for (let i = offset; i < bytes.length; i += 1) {
      const byte = bytes[i];
      if (isText) {
        if (isEscaped) isEscaped = false;
        else if (byte === BACKSLASH) isEscaped = true;
        else if (byte === QUOTE) {
          isText = false;
          // A key of the file, or of a record.
          if (depth <= 2 && start >= 0) {
            key = JSON.parse(Buffer.from(bytes.subarray(start, i + 1)).toString('utf8')) as string;
            start = -1;
          }
        }
        continue;
      }
      if (byte === QUOTE) {
        isText = true;
        if (depth <= 2) start = i;
      } else if (byte === OPEN || byte === OPEN_LIST) {
        depth += 1;
        if (depth === 2) inData = key === 'data';
        else if (depth === 3 && inData) start = i;
      } else if (byte === CLOSE || byte === CLOSE_LIST) {
        if (depth === 3 && inData) {
          yield [key, JSON.parse(Buffer.from(bytes.subarray(start, i + 1)).toString('utf8'))];
          start = -1;
        }
        depth -= 1;
      }
    }
  }
  if (depth !== 0 || isText) throw new Error('the file ended early');
}
