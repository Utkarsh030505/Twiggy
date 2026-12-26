// Next.js can normalize the internal URL from 127.0.0.1 to localhost.
// Match the browser's exact host and port, including on preview deployments.
export function sameOrigin(request: Request) {
  const host = request.headers.get("host");
  const protocol = request.headers.get("x-forwarded-proto") || new URL(request.url).protocol.slice(0, -1);
  return !!host && request.headers.get("origin") === `${protocol}://${host}`;
}
