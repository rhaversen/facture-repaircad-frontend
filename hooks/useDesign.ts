"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Group } from "three";

import {
  atCurrentRevision,
  designStream,
  errorText,
  fetchModel,
  getDesign,
  parameterMisfits,
  sendDesignMessage,
  setParameters,
} from "@/lib/forge";
import { loadGlb } from "@/lib/glb";
import type { BuiltGeometry, Design, GeometrySummary, Guide, Parameter } from "@/lib/types";

const RECONNECT_MS = 3000;

/** Whether a summary is of a made model, not of its revision alone. */
const isBuilt = (summary: GeometrySummary): summary is BuiltGeometry => "bytes" in summary;

/*
  One Forge design, live. The design's stream is the single source of change:
  agent turns and parameter rebuilds both arrive on it, so this hook only ever
  reacts to it (plus one GET on connect). The model follows the revision the
  backend names (geometry.revision), fetched from that revision's URL.
*/
export function useDesign(designId: string) {
  const [design, setDesign] = useState<Design | null>(null);
  const [missing, setMissing] = useState(false);
  // Null until the stream has said whether a turn is live.
  const [running, setRunning] = useState<boolean | null>(null);
  // Agent turns seen to finish since mount.
  const [turnsDone, setTurnsDone] = useState(0);
  const [model, setModel] = useState<Group | null>(null);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState("");
  const shownRevision = useRef<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    async function showGeometry(geometry: GeometrySummary | null) {
      // The revision this call claimed the model for: a re-read after a 410
      // is dropped once a newer revision has claimed it.
      let claimed: string | null = null;
      const show = async (named: GeometrySummary | null, design?: Design) => {
        if (claimed !== null) {
          if (signal.aborted || shownRevision.current !== claimed) return;
          shownRevision.current = null;
        }
        if (design !== undefined) setDesign(design);
        if (named === null || named.revision === shownRevision.current) return;
        const revision = named.revision;
        claimed = revision;
        shownRevision.current = revision;
        const scene = await loadGlb(designId, revision, () => fetchModel(designId, revision));
        // A newer revision may have started loading meanwhile; it wins. A
        // null scene: the revision outputs no model.
        if (signal.aborted || shownRevision.current !== revision) return;
        setModel(scene);
        if (scene === null || isBuilt(named)) return;
        // The summary named the revision alone: its model, made now that it
        // was loaded, gives the design's summary its guides.
        const made = (await getDesign(designId))?.geometry ?? null;
        if (signal.aborted || shownRevision.current !== revision) return;
        if (made !== null && made.revision === revision) setDesign((d) => (d ? { ...d, geometry: made } : d));
      };
      try {
        // The summary's revision first; when the design moved on since it
        // was read (410), the one the design names now.
        const read = await atCurrentRevision(designId, (design) => show(design.geometry, design), () => show(geometry));
        // The design was gone when re-read after a 410: nothing is shown of
        // the revision this call claimed.
        if (read === null && claimed !== null && shownRevision.current === claimed) shownRevision.current = null;
      } catch (err) {
        // Let the next sync retry this revision.
        if (claimed !== null && shownRevision.current === claimed) shownRevision.current = null;
        throw err;
      }
    }

    async function sync() {
      const next = await getDesign(designId);
      if (signal.aborted) return;
      if (next === null) {
        setMissing(true);
        controller.abort();
        return;
      }
      setDesign(next);
      await showGeometry(next.geometry);
    }

    // Stays connected for the hook's life, reconnecting after drops; each
    // (re)connect re-reads the design so nothing missed while away is lost.
    async function follow() {
      let live = false;
      const settle = () => {
        if (live) setTurnsDone((n) => n + 1);
        live = false;
        setRunning(false);
      };
      while (!signal.aborted) {
        try {
          const stream = designStream(designId, signal);
          void sync().catch((err) => console.warn("Design sync failed:", err));
          for await (const event of stream) {
            if (event.type === "running") {
              if (event.running) {
                live = true;
                setRunning(true);
              } else settle();
            }
            if (event.type === "parameters") {
              setDesign((d) => (d ? { ...d, parameters: event.parameters } : d));
            }
            if (event.type === "geometry") {
              setDesign((d) => (d ? { ...d, geometry: event.geometry } : d));
              void showGeometry(event.geometry).catch((err) =>
                console.warn("Model load failed:", err),
              );
            }
            if (event.type === "end") {
              settle();
              void sync().catch((err) => console.warn("Design sync failed:", err));
            }
          }
        } catch (err) {
          if (signal.aborted) return;
          console.warn("Design stream dropped:", err);
        }
        await new Promise((resolve) => setTimeout(resolve, RECONNECT_MS));
      }
    }

    void follow();
    return () => controller.abort();
  }, [designId]);

  /* Every staged value goes in one PATCH (null returns a parameter to its
     default). The rebuild's model and parameters also come in on the stream;
     the reply only tells whether the values were accepted. A rejection or a
     failed build leaves a warning — the caller keeps its staged values —
     and a rejection names its reason per parameter. */
  const applyParameters = useCallback(async (
    values: Record<string, number | null>,
  ): Promise<Record<string, string> | null> => {
    setApplying(true);
    setError("");
    try {
      const result = await setParameters(designId, values);
      setDesign((d) => (d ? { ...d, parameters: result.parameters, geometry: result.geometry } : d));
      if (result.build !== null && !result.build.ok) {
        setError("The model did not compile with these values.");
      }
      return null;
    } catch (err) {
      const misfits = parameterMisfits(err);
      setError(misfits
        ? "Some values could not be set — see the marked parameters."
        : errorText(err, "Could not apply the change."));
      return misfits;
    } finally {
      setApplying(false);
    }
  }, [designId]);

  const send = useCallback(async (message: string, imageIds: string[] = []) => {
    setError("");
    setRunning(true);
    try {
      await sendDesignMessage(designId, message, imageIds);
    } catch (err) {
      setRunning(false);
      setError(errorText(err, "Could not start generating the model."));
    }
  }, [designId]);

  const summary = design?.geometry ?? null;
  const guides: Guide[] = summary !== null && isBuilt(summary) ? summary.guides : [];
  const parameters: Parameter[] = (design?.parameters ?? []).filter((p) => p.min !== p.max);
  return { design, missing, running, turnsDone, model, guides, parameters, applying, error, applyParameters, send };
}
