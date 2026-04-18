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
  const [hostname, port] = headerHost.split(":");
  const isLoopback = hostname === "localhost" || hostname === "127.0.0.1";
  const lan = isLoopback ? getLanIp() : null;
  const resolvedHost = lan ? (port ? `${lan}:${port}` : lan) : headerHost;
  const joinUrl = `${url.protocol}//${resolvedHost}/`;
  return NextResponse.json({ joinUrl });
}
