"use client";

import { useEffect, useRef, useState } from "react";
import { CircleAlert, LoaderCircle, Mic, Square, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { recordingToWav } from "@/lib/wav";
import type { ErrorCode } from "@/server/action-state";
import { controlClass } from "@/components/styles";

/** Recording stops by itself here, which keeps the upload small. */
const MAX_SECONDS = 180;

function clock(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/**
 * A text box that can also be dictated into. The microphone records, the
 * speech is turned into text, and the text is added to whatever is already
 * in the box for the person to check. The recording itself is not kept.
 *
 * Works on its own inside a form (`name`, `defaultValue`), or controlled
 * (`value`, `onChange`).
 */
export function VoiceField({
  name,
  multiline = false,
  rows = 3,
  defaultValue = "",
  value,
  onChange,
  onDictated,
  placeholder,
  required = false,
  label,
}: {
  name?: string;
  multiline?: boolean;
  rows?: number;
  defaultValue?: string;
  value?: string;
  onChange?: (value: string) => void;
  /** Called when dictated text was added, for forms that record how a note was written. */
  onDictated?: () => void;
  placeholder?: string;
  required?: boolean;
  /** Accessible name, for a box that has no visible label. */
  label?: string;
}) {
  const t = useTranslations("common");
  const errors = useTranslations("errors");
  const [base, setBase] = useState(defaultValue);
  const [inner, setInner] = useState(defaultValue);
  const [phase, setPhase] = useState<"idle" | "recording" | "working">("idle");
  const [seconds, setSeconds] = useState(0);
  const [problem, setProblem] = useState<ErrorCode | null>(null);
  const root = useRef<HTMLSpanElement>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  // Set when a recording is thrown away, so stopping it does not upload it.
  const discarded = useRef(false);
  const latest = useRef("");

  // A saved form comes back with a new starting text; the box follows it.
  if (base !== defaultValue) {
    setBase(defaultValue);
    setInner(defaultValue);
  }
  const text = value ?? inner;
  const write = (next: string) => {
    if (value === undefined) setInner(next);
    onChange?.(next);
  };

  useEffect(() => {
    latest.current = text;
  }, [text]);

  const stop = (discard: boolean) => {
    discarded.current = discard;
    if (recorder.current?.state === "recording") recorder.current.stop();
  };

  useEffect(() => {
    const node = root.current;
    const form = node?.closest("form");
    const dialog = node?.closest("dialog");
    // A saved form starts again from its starting text.
    const reset = () => {
      setInner(defaultValue);
      setProblem(null);
    };
    // Closing the sheet mid-recording throws the recording away.
    const abandon = () => {
      discarded.current = true;
      if (recorder.current?.state === "recording") recorder.current.stop();
    };
    form?.addEventListener("gc:done", reset);
    dialog?.addEventListener("close", abandon);
    return () => {
      form?.removeEventListener("gc:done", reset);
      dialog?.removeEventListener("close", abandon);
      abandon();
    };
  }, [defaultValue]);

  useEffect(() => {
    if (phase !== "recording") return;
    const timer = setInterval(() => setSeconds((count) => count + 1), 1000);
    return () => clearInterval(timer);
  }, [phase]);

  useEffect(() => {
    if (phase === "recording" && seconds >= MAX_SECONDS) stop(false);
  }, [phase, seconds]);

  const send = async (recording: Blob) => {
    setPhase("working");
    try {
      // The speech model does not take the browser's own recording format.
      const audio = await recordingToWav(recording).catch(() => recording);
      const body = new FormData();
      body.set("audio", audio, "dictation");
      const response = await fetch("/api/dictate", { method: "POST", body });
      const heard = (await response.json()) as { text: string } | { error: ErrorCode };
      if ("error" in heard) {
        setProblem(heard.error);
        return;
      }
      // Dictation adds to whatever is already written rather than replacing it.
      const before = latest.current.trimEnd();
      write(before ? `${before}${multiline ? "\n" : " "}${heard.text}` : heard.text);
      onDictated?.();
    } catch {
      setProblem("voice_failed");
    } finally {
      setPhase("idle");
    }
  };

  const record = async () => {
    setProblem(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setProblem("voice_unsupported");
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setProblem("voice_mic_blocked");
      return;
    }
    const next = new MediaRecorder(stream);
    const chunks: Blob[] = [];
    next.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data);
    };
    next.onstop = () => {
      stream.getTracks().forEach((track) => track.stop());
      recorder.current = null;
      if (discarded.current) {
        setPhase("idle");
        return;
      }
      void send(new Blob(chunks, { type: next.mimeType }));
    };
    discarded.current = false;
    recorder.current = next;
    setSeconds(0);
    setPhase("recording");
    next.start();
  };

  const shared = {
    name,
    value: text,
    placeholder,
    required,
    "aria-label": label,
    // The text may be in another language than the page, so each paragraph takes its own direction.
    className: `${controlClass} pe-11 [unicode-bidi:plaintext]`,
  };
  const micLabel = phase === "recording" ? t("dictateStop") : t("dictate");

  return (
    <span ref={root} className="grid gap-1.5">
      <span className="relative block">
        {multiline ? (
          <textarea {...shared} rows={rows} onChange={(event) => write(event.target.value)} />
        ) : (
          <input {...shared} autoComplete="off" onChange={(event) => write(event.target.value)} />
        )}
        <button
          type="button"
          aria-label={micLabel}
          title={micLabel}
          aria-pressed={phase === "recording"}
          disabled={phase === "working"}
          onClick={() => (phase === "recording" ? stop(false) : void record())}
          className={`absolute end-1.5 top-1.5 grid size-7 place-items-center rounded-lg transition disabled:opacity-70 ${
            phase === "recording"
              ? "bg-danger text-white shadow-soft"
              : "bg-gold-soft text-gold hover:bg-[#efdfba]"
          }`}
        >
          {phase === "recording" ? (
            <Square className="size-3 fill-current" aria-hidden />
          ) : phase === "working" ? (
            <LoaderCircle className="size-4 animate-spin" aria-hidden />
          ) : (
            <Mic className="size-4" aria-hidden />
          )}
        </button>
      </span>
      {phase === "recording" ? (
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          <span className="tabular flex items-center gap-1.5 font-semibold text-danger" role="timer">
            <span className="size-2 animate-pulse rounded-full bg-danger" aria-hidden />
            {clock(seconds)} / {clock(MAX_SECONDS)}
          </span>
          <button
            type="button"
            className="inline-flex items-center gap-1 font-medium text-muted hover:text-foreground"
            onClick={() => stop(true)}
          >
            <X className="size-3.5" aria-hidden />
            {t("voiceDiscard")}
          </button>
        </span>
      ) : null}
      {phase === "working" ? (
        <span className="text-xs font-medium text-gold" role="status">
          {t("voiceWorking")}
        </span>
      ) : null}
      {problem && phase === "idle" ? (
        <span role="alert" className="flex items-center gap-1.5 text-xs font-medium text-danger">
          <CircleAlert className="size-3.5 shrink-0" aria-hidden />
          {errors(problem)}
        </span>
      ) : null}
    </span>
  );
}
