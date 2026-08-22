import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

function constantTimeMatch(actual: string, expected: string) {
  const length = Math.max(actual.length, expected.length);
  let mismatch = actual.length ^ expected.length;

  for (let index = 0; index < length; index += 1) {
    mismatch |= (actual.charCodeAt(index) || 0) ^ (expected.charCodeAt(index) || 0);
  }

  return mismatch === 0;
}

function readBasicCredentials(header: string | null) {
  if (!header?.startsWith("Basic ")) return null;

  try {
    const decoded = atob(header.slice(6));
    const separator = decoded.indexOf(":");
    if (separator < 0) return null;

    return {
      username: decoded.slice(0, separator),
      password: decoded.slice(separator + 1),
    };
  } catch {
    return null;
  }
}

export function proxy(request: NextRequest) {
  const hostname = request.nextUrl.hostname;
  const forwardedByCloudflare = Boolean(
    request.headers.get("cf-ray") || request.headers.get("cf-connecting-ip"),
  );
  if (!forwardedByCloudflare && (hostname === "127.0.0.1" || hostname === "localhost" || hostname === "::1")) {
    return NextResponse.next();
  }

  const expectedUsername = process.env.APP_BASIC_AUTH_USER;
  const expectedPassword = process.env.APP_BASIC_AUTH_PASSWORD;

  if (!expectedUsername || !expectedPassword) {
    return new NextResponse("Private preview authentication is not configured.", {
      status: 503,
      headers: { "Cache-Control": "no-store" },
    });
  }

  const credentials = readBasicCredentials(request.headers.get("authorization"));
  const authenticated =
    credentials &&
    constantTimeMatch(credentials.username, expectedUsername) &&
    constantTimeMatch(credentials.password, expectedPassword);

  if (!authenticated) {
    return new NextResponse("Authentication required.", {
      status: 401,
      headers: {
        "Cache-Control": "no-store",
        "WWW-Authenticate": 'Basic realm="MoleculePilot private preview", charset="UTF-8"',
      },
    });
  }

  const response = NextResponse.next();
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export const config = {
  matcher: "/:path*",
};
