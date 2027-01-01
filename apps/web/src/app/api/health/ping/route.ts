import { NextResponse, type NextRequest } from "next/server";
import { withApiHandler } from "@/server/api";

export const dynamic = "force-dynamic";

export const GET = withApiHandler(
  (_request: NextRequest) =>
    new NextResponse(null, {
      status: 204,
      headers: {
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
      },
    }),
);
