import "server-only";

import type { ErrorCode } from "@/server/action-state";

const STATUS: Partial<Record<ErrorCode, number>> = { forbidden: 403, not_found: 404 };

/** JSON answer of a lab or notification endpoint; an `{ error }` result becomes the matching HTTP status. */
export function respond(result: object, created = false) {
  const headers = { "Cache-Control": "private, no-store" };
  if ("error" in result) {
    return Response.json(result, { status: STATUS[result.error as ErrorCode] ?? 400, headers });
  }
  return Response.json(result, { status: created ? 201 : 200, headers });
}

/** The JSON body of a request as a flat record of strings; null when it is not a JSON object. */
export async function readBody(request: Request): Promise<Record<string, string> | null> {
  try {
    const body: unknown = await request.json();
    if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
    return Object.fromEntries(
      Object.entries(body).map(([key, value]) => [key, typeof value === "string" ? value : value == null ? "" : String(value)]),
    );
  } catch {
    return null;
  }
}
