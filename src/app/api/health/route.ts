export const runtime = "nodejs";
export function GET() {
  return Response.json({ status: "ok", slice: "foundation", integrationReady: false }, { headers: { "Cache-Control": "no-store" } });
}
