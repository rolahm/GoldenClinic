import { getActor } from "@/lib/auth";
import { MAX_VOICE_BYTES, transcribeRecording } from "@/server/voice";

/** Takes a dictated recording from signed-in staff and answers with its text. The audio is not stored. */
export async function POST(request: Request) {
  // Each call costs money, so another site must not be able to trigger one from a staff browser.
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return Response.json({ error: "forbidden" }, { status: 403 });
  await getActor();
  const audio = (await request.formData()).get("audio");
  if (!(audio instanceof File)) return Response.json({ error: "invalid" }, { status: 400 });
  if (audio.size > MAX_VOICE_BYTES) return Response.json({ error: "voice_too_long" }, { status: 413 });
  const result = await transcribeRecording(new Uint8Array(await audio.arrayBuffer()));
  return Response.json(result, { status: "error" in result ? 422 : 200 });
}
