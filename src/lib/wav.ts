/** Largest upload the voice-note endpoint takes. */
const MAX_BYTES = 4 * 1024 * 1024;
const HEADER_BYTES = 44;

/**
 * Turns a browser recording into a mono WAV file. Browsers record speech as
 * Opus, which the speech-to-text model rejects; plain WAV is accepted from
 * every browser. Runs in the browser only.
 */
export async function recordingToWav(recording: Blob): Promise<Blob> {
  const context = new AudioContext();
  try {
    const decoded = await context.decodeAudioData(await recording.arrayBuffer());
    // 16 kHz is what speech models work at. A long recording drops to 11 kHz so it still fits the upload limit.
    const rate = HEADER_BYTES + Math.ceil(decoded.duration * 16_000) * 2 <= MAX_BYTES ? 16_000 : 11_025;
    const frames = Math.max(1, Math.ceil(decoded.duration * rate));
    const offline = new OfflineAudioContext(1, frames, rate);
    const source = offline.createBufferSource();
    source.buffer = decoded;
    source.connect(offline.destination);
    source.start();
    const samples = (await offline.startRendering()).getChannelData(0);

    const view = new DataView(new ArrayBuffer(HEADER_BYTES + samples.length * 2));
    const text = (offset: number, value: string) => {
      for (let index = 0; index < value.length; index++) view.setUint8(offset + index, value.charCodeAt(index));
    };
    text(0, "RIFF");
    view.setUint32(4, 36 + samples.length * 2, true);
    text(8, "WAVE");
    text(12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); // PCM
    view.setUint16(22, 1, true); // mono
    view.setUint32(24, rate, true);
    view.setUint32(28, rate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    text(36, "data");
    view.setUint32(40, samples.length * 2, true);
    for (let index = 0; index < samples.length; index++) {
      const value = Math.max(-1, Math.min(1, samples[index]));
      view.setInt16(HEADER_BYTES + index * 2, value < 0 ? value * 0x8000 : value * 0x7fff, true);
    }
    return new Blob([view.buffer], { type: "audio/wav" });
  } finally {
    void context.close();
  }
}
