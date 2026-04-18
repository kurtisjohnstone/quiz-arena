import { NextResponse } from "next/server";
import os from "os";

function getLanIp(): string | null {
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] ?? []) {
      if (net.family === "IPv4" && !net.internal) {
        return net.address;
      }
    }
  }
  return null;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const headerHost = request.headers.get("host") ?? url.host;
  const proto =
    request.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "");
  const [hostname, port] = headerHost.split(":");
  const isVercel = !!process.env.VERCEL;
  const isLoopback = hostname === "localhost" || hostname === "127.0.0.1";
  const lan = !isVercel && isLoopback ? getLanIp() : null;
  const resolvedHost = lan ? (port ? `${lan}:${port}` : lan) : headerHost;
  return NextResponse.json({ joinUrl: `${proto}://${resolvedHost}/` });
}
