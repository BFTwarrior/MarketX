import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export function GET() {
  if (process.env.NODE_ENV === "production") {
    return new Response(null, {
      status: 404,
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  }

  return NextResponse.json(
    {
      service: "marketlens",
      apiVersion: 1,
      status: "ready",
      projectRoot: process.cwd(),
    },
    { headers: { "Cache-Control": "no-store, max-age=0" } },
  );
}
