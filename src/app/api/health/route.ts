import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { redisPing } from "@/lib/redis";

export async function GET() {
  let dbConnected = false;
  try {
    await prisma.$queryRaw`SELECT 1`;
    dbConnected = true;
  } catch {
    dbConnected = false;
  }

  const redis = await redisPing();

  return NextResponse.json({
    ok: true,
    service: "tws-calender-system",
    dbConnected,
    redis,
    timestamp: new Date().toISOString(),
  });
}
