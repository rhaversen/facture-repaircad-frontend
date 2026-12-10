import { describe, expect, it } from "vitest";

import { forgeReferencePhotoNumbers, handoffMessage, handoffsOf, referencePhotos, stageOf } from "@/lib/flow";
import type { FlowMessage, FlowRun, RunningDoc } from "@/lib/types";

const S2 = "node-s2";
const run = (patch: Partial<FlowRun>): FlowRun => ({
  _id: "run",
  pipelineId: "main",
  status: "idle",
  currentNodeId: "node-s0",
  runningDoc: {},
  ...patch,
});

const message = (parts: unknown): FlowMessage =>
  ({ role: "user", content: parts }) as FlowMessage;

/* A hydrated photo part as the API's read path emits it. */
const photo = (id: string): unknown =>
  ({ type: "file", mediaType: "image/jpeg", data: `data:image/jpeg;base64,${id}`, imageId: id });

const photoTurn = (ids: string[], text = "description"): FlowMessage =>
  message([{ type: "text", text }, ...ids.map(photo)]);

/* Photos 1-3 at intake, photo 4 in a clarification. */
const transcript = (): FlowMessage[] => [
  photoTurn(["a", "b", "c"]),
  { role: "assistant", content: "Which side broke?" },
  message([{ type: "text", text: "hello" }]),
  photoTurn(["d"], "clarification"),
];

const docOf = (list: string): RunningDoc => ({ forge_reference_photos: list }) as RunningDoc;

describe("forgeReferencePhotoNumbers", () => {
  it("reads a JSON array of numbers", () => {
    expect(forgeReferencePhotoNumbers(docOf("[3, 1]"))).toEqual([3, 1]);
  });

  it("reads \"Photo N\" and numeric strings as N", () => {
    expect(forgeReferencePhotoNumbers(docOf('["Photo 2", "photo4", "3"]'))).toEqual([2, 4, 3]);
  });

  it("dedupes but keeps the first order", () => {
    expect(forgeReferencePhotoNumbers(docOf("[4, 1, 4]"))).toEqual([4, 1]);
  });

  it("reads the first bracket group when commentary surrounds it", () => {
    expect(forgeReferencePhotoNumbers(docOf("stored: [1, Photo 3] the crack and the sibling"))).toEqual([1, 3]);
  });

  it("drops anything that is not a photo number", () => {
    expect(forgeReferencePhotoNumbers(docOf('[0, 1.5, "6ae0be23b626147bcdcce12e", null, 2]'))).toEqual([2]);
  });

  it("is empty for a missing, blank or non-list field", () => {
    expect(forgeReferencePhotoNumbers(undefined)).toEqual([]);
    expect(forgeReferencePhotoNumbers({} as RunningDoc)).toEqual([]);
    expect(forgeReferencePhotoNumbers(docOf(""))).toEqual([]);
    expect(forgeReferencePhotoNumbers(docOf('{"a":1}'))).toEqual([]);
    expect(forgeReferencePhotoNumbers(docOf("broken"))).toEqual([]);
  });
});

describe("referencePhotos", () => {
  it("picks photos by their number across every turn, in the document's order", () => {
    expect(referencePhotos(docOf("[4, 2]"), transcript())).toEqual([
      { number: 4, part: photo("d") },
      { number: 2, part: photo("b") },
    ]);
  });

  it("drops numbers the run does not have", () => {
    expect(referencePhotos(docOf("[9, 1]"), transcript())).toEqual([{ number: 1, part: photo("a") }]);
  });

  it("sends no photos when the document lists none", () => {
    expect(referencePhotos(undefined, transcript())).toEqual([]);
    expect(referencePhotos(docOf("[]"), transcript())).toEqual([]);
  });

  it("caps the list, keeping the document's order first", () => {
    expect(referencePhotos(docOf("[3, 1]"), transcript(), 1)).toEqual([{ number: 3, part: photo("c") }]);
  });

  it("counts a photo without bytes but cannot send it", () => {
    const messages = [message([{ type: "user-image", imageId: "x" }, photo("y")])];
    expect(referencePhotos(docOf("[1, 2]"), messages)).toEqual([{ number: 2, part: photo("y") }]);
  });
});

describe("handoffMessage", () => {
  it("opens the brief by naming the attached photos in order", () => {
    expect(handoffMessage("# Repair Goal", [4, 1])).toBe(
      "Attached images, in order: Photo 4, Photo 1\n\n# Repair Goal",
    );
  });

  it("is the brief alone without photos", () => {
    expect(handoffMessage("# Repair Goal", [])).toBe("# Repair Goal");
  });
});

describe("handoffsOf", () => {
  it("keeps the non-empty handoffs in order, trimmed", () => {
    expect(
      handoffsOf({ forge_handoff_1: " a ", forge_handoff_2: "", forge_handoff_3: "c" }),
    ).toEqual(["a", "c"]);
    expect(handoffsOf(undefined)).toEqual([]);
  });
});

describe("stageOf", () => {
  it("is intake for an untouched run with no user turn", () => {
    expect(stageOf(run({}), false, S2)).toBe("intake");
  });

  it("is planning once the intake was sent, even before the pipeline wrote anything", () => {
    expect(stageOf(run({}), true, S2)).toBe("planning");
    expect(stageOf(run({ status: "running" }), false, S2)).toBe("planning");
  });

  it("is clarification while the run waits on the clarification node", () => {
    const parked = run({ currentNodeId: S2, runningDoc: { repair_state: "x" } });
    expect(stageOf(parked, true, S2)).toBe("clarification");
    expect(stageOf({ ...parked, status: "running" }, true, S2)).toBe("planning");
  });

  it("is designs once the handoff node has finished, and stays there", () => {
    const handed = run({ runningDoc: { forge_handoff_1: "brief" } });
    expect(stageOf({ ...handed, status: "running" }, true, S2)).toBe("planning");
    expect(stageOf(handed, true, S2)).toBe("designs");
    expect(stageOf({ ...handed, currentNodeId: S2 }, true, S2)).toBe("designs");
  });
});
