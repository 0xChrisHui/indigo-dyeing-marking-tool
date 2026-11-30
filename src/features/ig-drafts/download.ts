export type PartialPack = {
  etag: string;
  chunks: Uint8Array<ArrayBuffer>[];
  size: number;
};

export async function readPack(response: Response, previous?: PartialPack): Promise<{ blob?: Blob; partial?: PartialPack }> {
  const etag = response.headers.get("etag");
  const resumed = response.status === 206;
  const range = resumed ? /^bytes (\d+)-(\d+)\/(\d+)$/.exec(response.headers.get("content-range") ?? "") : null;
  const rangeTotal = range ? Number(range[3]) : undefined;
  if (resumed && (!previous || etag !== previous.etag || rangeTotal === undefined ||
      Number(range?.[1]) !== previous.size || Number(range?.[2]) !== rangeTotal - 1)) return {};
  if (!response.body) return {};

  const part = resumed ? previous : undefined;
  const chunks = part?.chunks.slice() ?? [];
  let size = part?.size ?? 0;
  const bytes = response.headers.has("content-encoding") ? null : response.headers.get("content-length");
  const total = rangeTotal ?? (bytes === null ? undefined : Number(bytes));
  const reader = response.body.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value.slice());
      size += value.byteLength;
    }
    if (total === undefined || size === total) return { blob: new Blob(chunks, { type: "application/zip" }) };
  } catch {
    // A failed stream can still have delivered bytes suitable for the next range request.
  } finally {
    reader.releaseLock();
  }
  return etag && size > 0 && (total === undefined || size < total) ? { partial: { etag, chunks, size } } : {};
}
