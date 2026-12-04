import "server-only";

import { transcribe } from "ai";
import { fail, type ErrorCode } from "@/server/action-state";

/**
 * Goes through Vercel AI Gateway, where this model is listed as zero data
 * retention with every provider, which is why it was picked for patient notes.
 */
const TRANSCRIBE_MODEL = process.env.VOICE_TRANSCRIBE_MODEL || "microsoft/mai-transcribe-2.5";

/** Vercel rejects request bodies over 4.5 MB; a three-minute recording is under this. */
export const MAX_VOICE_BYTES = 4 * 1024 * 1024;

/** HTTP status of a failed gateway call, wherever the SDK tucked it. */
function statusOf(error: unknown): number | null {
  for (let step = error, depth = 0; step && typeof step === "object" && depth < 4; depth++) {
    const bag = step as { statusCode?: unknown; lastError?: unknown; cause?: unknown };
    if (typeof bag.statusCode === "number") return bag.statusCode;
    step = bag.lastError ?? bag.cause;
  }
  return null;
}

/**
 * Turns a dictated recording into text. Nothing is saved: the text lands in
 * the box that was dictated into, for the person to check and save as usual.
 */
export async function transcribeRecording(audio: Uint8Array): Promise<{ text: string } | { error: ErrorCode }> {
  // On Vercel the gateway is reached with the project's own identity, so no key is needed there.
  if (!process.env.AI_GATEWAY_API_KEY && !process.env.VERCEL_OIDC_TOKEN && !process.env.VERCEL) {
    return fail("voice_not_ready");
  }
  if (audio.byteLength === 0) return fail("voice_empty");
  if (audio.byteLength > MAX_VOICE_BYTES) return fail("voice_too_long");
  try {
    const heard = await transcribe({ model: TRANSCRIBE_MODEL, audio });
    const text = heard.text.trim();
    return text ? { text } : fail("voice_empty");
  } catch (error) {
    const status = statusOf(error);
    // The message never contains the recording or the key, so it is safe to log.
    console.error("Dictation failed:", status, error instanceof Error ? error.message : error);
    // 401 bad key, 402 no credit or budget used up, 403 the account still needs a card.
    if (status === 401 || status === 402 || status === 403) return fail("voice_not_ready");
    return fail("voice_failed");
  }
}
