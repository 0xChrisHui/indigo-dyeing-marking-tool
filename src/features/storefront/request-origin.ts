export function matchesRequestOrigin(request: Request, origin: string) {
  const target = new URL(request.url);
  const host = request.headers.get("host");
  // Next normalizes loopback hostnames in request.url. The incoming Host keeps the browser's spelling.
  if (host) target.host = host;
  return origin === target.origin;
}
