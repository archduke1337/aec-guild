export const runtime = "nodejs";
export function GET() {
  return Response.json({ status: "ok", slice: "phase-six", integrationReady: false }, { headers: { "Cache-Control": "no-store" } });
}
