"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { noteAction } from "@/server/actions";
import { ActionForm, Field, SubmitButton } from "@/components/ui";
import { VoiceField } from "@/components/voice-field";

/** New clinical note: one box, typed or dictated. */
export function NoteForm({ patientId }: { patientId: string }) {
  const t = useTranslations("common");
  const [dictated, setDictated] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = root.current;
    // A saved note starts the next one as typed again.
    const reset = () => setDictated(false);
    node?.addEventListener("gc:done", reset);
    return () => node?.removeEventListener("gc:done", reset);
  }, []);

  return (
    <div ref={root}>
      <ActionForm action={noteAction} className="grid gap-4">
        <input type="hidden" name="patientId" value={patientId} />
        <input type="hidden" name="tab" value="clinical" />
        <input type="hidden" name="source" value={dictated ? "voice" : "manual"} />
        <Field label={t("soap")}>
          <VoiceField name="body" multiline rows={7} required onDictated={() => setDictated(true)} />
        </Field>
        <p className="text-xs text-muted">{t("voiceHint")}</p>
        <div>
          <SubmitButton label={t("save")} pendingLabel={t("saving")} className="w-full sm:w-auto" />
        </div>
      </ActionForm>
    </div>
  );
}
