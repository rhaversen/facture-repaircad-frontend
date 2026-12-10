"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import Page from "@/components/Page";
import { Button, ErrorBox, Loading } from "@/components/ui";
import Picker from "./Picker";
import Workspace from "./Workspace";
import { createDesign, errorText, sendDesignMessage, uploadImages } from "@/lib/forge";
import { fetchMessages, handoffMessage, handoffsOf, photoFilesOf, referencePhotos } from "@/lib/flow";
import { loadDesigns, storeDesigns } from "@/lib/store";
import type { FlowRun } from "@/lib/types";

/* One design per handoff. The ids are stored only once every brief was sent,
   so a stored design always has its generation turn behind it.
   The run's reference photos (exactly the ones the document's
   forge_reference_photos numbers, none if it names none) are uploaded to
   Forge once and attached to every generation turn, so the Forge agent starts
   from the actual repair photos; each brief opens by naming them in order. */
async function generateDesigns(run: FlowRun, handoffs: string[]): Promise<string[]> {
  const messages = await fetchMessages(run._id);
  const photos = referencePhotos(run.runningDoc, messages);
  const numbers = photos.map((photo) => photo.number);
  const imageIds = await uploadImages(await photoFilesOf(photos.map((photo) => photo.part), numbers));
  const ids = await Promise.all(handoffs.map(() => createDesign()));
  await Promise.all(
    ids.map((id, i) => sendDesignMessage(id, handoffMessage(handoffs[i], numbers), imageIds)),
  );
  return ids;
}

/*
  Steps 5–7. The designs are the only state worth keeping (their ids are in
  localStorage, their content on Forge); which one is open, and whether the
  final view is showing, are plain view state that a refresh drops back to
  the picker.

  The workspace is keyed by design, so switching designs swaps the whole
  workspace; each design brings back its own AfterForge conversation.
*/
export default function DesignStage({ run }: { run: FlowRun }) {
  const handoffs = useMemo(() => handoffsOf(run.runningDoc), [run.runningDoc]);
  const [designIds, setDesignIds] = useState(() => loadDesigns(run._id));
  const [error, setError] = useState("");
  const [designId, setDesignId] = useState<string | null>(null);
  const [view, setView] = useState<"pick" | "edit" | "final">("pick");
  const generating = useRef(false);

  const generate = useCallback(() => {
    if (generating.current) return;
    generating.current = true;
    generateDesigns(run, handoffs)
      .then((ids) => {
        storeDesigns(run._id, ids);
        setDesignIds(ids);
      })
      .catch((err) => setError(errorText(err, "The designs could not be started.")))
      .finally(() => {
        generating.current = false;
      });
  }, [run, handoffs]);

  useEffect(() => {
    if (designIds.length === 0) generate();
  }, [designIds.length, generate]);

  const edit = (id: string) => {
    setDesignId(id);
    setView("edit");
  };

  const step = view === "pick" ? 5 : view === "edit" ? 6 : 7;
  const progress = {
    step,
    backTo: view === "final" ? [5, 6] : view === "edit" ? [5] : [],
    onStep: (n: number) => (n === 5 ? setView("pick") : edit(designId!)),
  };

  if (view !== "pick" && designId !== null) {
    const index = Math.max(0, designIds.indexOf(designId));
    return (
      <Page progress={progress}>
        <Workspace
          key={designId}
          designId={designId}
          handoff={handoffs[index] ?? handoffs[0]}
          handoffVariant={`forge_handoff_${index + 1}`}
          designIntent={run.runningDoc?.fabrication_design_intent ?? ""}
          final={view === "final"}
          onFinal={() => setView("final")}
        />
      </Page>
    );
  }

  return (
    <Page progress={progress} bleed>
      {designIds.length > 0 ? (
        <Picker
          designIds={designIds}
          handoffs={handoffs}
          initial={designId}
          onContinue={edit}
        />
      ) : error ? (
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
          <p className="font-medium">The designs could not be started.</p>
          <ErrorBox className="w-full">{error}</ErrorBox>
          <Button
            variant="primary"
            onClick={() => {
              setError("");
              generate();
            }}
          >
            Try again
          </Button>
        </div>
      ) : (
        <Loading className="flex-1">Starting the designs…</Loading>
      )}
    </Page>
  );
}
