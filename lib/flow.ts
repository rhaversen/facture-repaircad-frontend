import axios from "axios";

import { FLOW_MODEL } from "./config";
import { FLOW_API_BASE } from "./env";
import { FORGE_MAX_IMAGES } from "./forge";
import { transcriptPhotos } from "./intake";
import type { FlowMessage, FlowRun, MessageContentPart, RunningDoc } from "./types";

const flowApi = axios.create({ baseURL: FLOW_API_BASE, withCredentials: true });

/*
  Pipelines are bound by NAME, the stable contract; their ids change whenever
  the flow server reseeds. A missing name means the contract changed and the
  app must be redeployed against it, so there is no fallback.
*/
const MAIN_PIPELINE = "RepairCAD2.0";
const REFINEMENT_PIPELINE = "AfterForge2.0";
const CLARIFICATION_NODE_LABEL = "S2";

export interface Pipelines {
  main: string;
  refinement: string;
  clarificationNode: string;
}

let pipelines: Promise<Pipelines> | null = null;

export function resolvePipelines(): Promise<Pipelines> {
  pipelines ??= flowApi.get("/public/pipelines").then((res) => {
    const list: { _id: string; name: string; nodes?: { _id: string; label?: string }[] }[] =
      res.data.pipelines ?? [];
    const main = list.find((p) => p.name === MAIN_PIPELINE);
    const refinement = list.find((p) => p.name === REFINEMENT_PIPELINE);
    const clarification = main?.nodes?.find((n) =>
      (n.label ?? "").includes(CLARIFICATION_NODE_LABEL),
    );
    if (!main || !refinement || !clarification) {
      throw new Error(`The flow server is missing the ${MAIN_PIPELINE} or ${REFINEMENT_PIPELINE} pipeline.`);
    }
    return {
      main: main._id,
      refinement: refinement._id,
      clarificationNode: clarification._id,
    };
  });
  pipelines.catch(() => {
    pipelines = null;
  });
  return pipelines;
}

export async function listRuns(): Promise<FlowRun[]> {
  const [{ main }, res] = await Promise.all([resolvePipelines(), flowApi.get("/runs")]);
  return (res.data.runs ?? []).filter((run: FlowRun) => run.pipelineId === main);
}

export async function createRun(pipelineId: string): Promise<FlowRun> {
  const res = await flowApi.post("/runs", { pipelineId });
  return res.data.run;
}

/** Null when the run is gone (deleted, or not this user's). */
export async function fetchRun(runId: string): Promise<FlowRun | null> {
  try {
    const res = await flowApi.get(`/runs/${runId}`);
    return res.data.run;
  } catch (err) {
    if (axios.isAxiosError(err) && err.response?.status === 404) return null;
    throw err;
  }
}

export async function fetchMessages(runId: string): Promise<FlowMessage[]> {
  const res = await flowApi.get(`/runs/${runId}/messages`);
  return res.data.messages ?? [];
}

/* Images upload first as user-level assets; their ids ride on the message. */
async function uploadImages(files: File[]): Promise<string[]> {
  if (files.length === 0) return [];
  const form = new FormData();
  for (const file of files) form.append("files", file, file.name);
  const res = await flowApi.postForm("/uploads", form);
  return res.data.images ?? [];
}

/* Starts a turn on a settled run. The server answers 202 at once and the turn
   runs detached; follow it by polling the run until it is no longer running.
   Uploaded photos join the transcript in the order sent; the Nth is Photo N,
   the number the user's messages label it with and S9's
   forge_reference_photos lists (see transcriptPhotos). */
export async function sendMessage(runId: string, content: string, files: File[] = []) {
  const imageIds = await uploadImages(files);
  await flowApi.post(`/runs/${runId}/messages`, {
    content,
    model: FLOW_MODEL,
    ...(imageIds.length > 0 ? { imageIds } : {}),
  });
}

/** The pipeline's handoff documents, one per design to generate. */
export function handoffsOf(doc: RunningDoc | undefined): string[] {
  return [doc?.forge_handoff_1, doc?.forge_handoff_2, doc?.forge_handoff_3]
    .filter((value): value is string => typeof value === "string" && value.trim() !== "")
    .map((value) => value.trim());
}

/* Parse the forge_reference_photos document into photo numbers: the Nth photo
   the user sent is Photo N (see transcriptPhotos). The canonical shape is a
   JSON array of numbers ([1, 3, 4]); "Photo 3" and "3" read as 3 too, and a
   list the JSON parser rejects (commentary around it) is read from its first
   bracket group. Order is the agent's send order; duplicates collapse to the
   first occurrence. */
export function forgeReferencePhotoNumbers(doc: RunningDoc | undefined): number[] {
  const text = (doc?.forge_reference_photos ?? "").trim();
  let items: unknown[];
  try {
    const parsed: unknown = JSON.parse(text);
    items = Array.isArray(parsed) ? parsed : [];
  } catch {
    items = text.match(/\[([^\]]*)\]/)?.[1].split(",") ?? [];
  }
  const numbers = items.flatMap((item) => {
    if (typeof item !== "number" && typeof item !== "string") return [];
    const match = /^["']?\s*(?:photo\s*)?(\d+)\s*["']?$/i.exec(String(item).trim());
    return match && Number(match[1]) > 0 ? [Number(match[1])] : [];
  });
  return [...new Set(numbers)];
}

/** The photos Forge receives: exactly the ones the document's
    forge_reference_photos numbers, in its order, each with its number.
    Numbers the run does not have drop out; a document that names none sends
    none. Capped at what one Forge message can carry. */
export function referencePhotos(
  doc: RunningDoc | undefined,
  messages: FlowMessage[],
  maxPhotos = FORGE_MAX_IMAGES,
): { number: number; part: MessageContentPart }[] {
  const photos = transcriptPhotos(messages);
  return forgeReferencePhotoNumbers(doc)
    .flatMap((number) => {
      const part = photos[number - 1];
      return typeof part?.data === "string" ? [{ number, part }] : [];
    })
    .slice(0, maxPhotos);
}

/** A handoff as the Forge message that carries its photos: a first line maps
    the attached images, in order, to the photo numbers the brief uses. */
export function handoffMessage(handoff: string, numbers: number[]): string {
  if (numbers.length === 0) return handoff;
  return `Attached images, in order: ${numbers.map((n) => `Photo ${n}`).join(", ")}\n\n${handoff}`;
}

/** Photo parts as uploadable JPEG files, named after their photo numbers
    (by default their 1-based position in `parts`). */
export async function photoFilesOf(
  parts: MessageContentPart[],
  numbers = parts.map((_, index) => index + 1),
): Promise<File[]> {
  return Promise.all(
    parts.map(async (part, index) => {
      const blob = await (await fetch(String(part.data))).blob();
      return new File([blob], `repair-photo-${numbers[index]}.jpg`, {
        type: blob.type || "image/jpeg",
      });
    }),
  );
}

export type RunStage = "intake" | "planning" | "clarification" | "designs";

/*
  Where a main run is, from the run alone (plus whether it has a user turn,
  which only matters before the pipeline has written anything). The handoff
  makes it final: from then on the run is only ever in the design stage.
*/
export function stageOf(
  run: FlowRun,
  hasUserTurn: boolean,
  clarificationNode: string,
): RunStage {
  // The handoff node writes its fields as it goes; wait for it to finish.
  if (handoffsOf(run.runningDoc).length > 0 && run.status !== "running") return "designs";
  const untouched =
    run.status !== "running" && Object.keys(run.runningDoc ?? {}).length === 0;
  if (untouched && !hasUserTurn) return "intake";
  if (run.status === "idle" && run.currentNodeId === clarificationNode) return "clarification";
  return "planning";
}
