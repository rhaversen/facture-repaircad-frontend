import { describe, expect, it } from "vitest";

import {
  bootstrapMessage,
  hiddenMessageCount,
  instructionMessage,
  instructionPhotoParts,
  modelUpdateMessage,
  viewFiles,
} from "@/lib/refinement";
import type { FlowMessage, MessageContentPart } from "@/lib/types";

const stepContext = { text: "Build OK", revision: "r1", images: [{ view: "front", image: "" }] };
const bootstrap = bootstrapMessage({
  designId: "d1",
  handoff: "Brief",
  handoffVariant: "forge_handoff_1",
  designIntent: "PLA print",
  parameters: [],
  stepContext,
});
const update = modelUpdateMessage({ parameters: [], stepContext });

describe("refinement messages", () => {
  it("heads the model sections by their state fields in both messages", () => {
    for (const message of [bootstrap, update]) {
      expect(message).toContain("# current_model_context\n");
      expect(message).toContain("# current_model_visual_context\n");
    }
    expect(bootstrap).toContain("# fabrication_design_intent\n\nPLA print");
    expect(update.startsWith("# Model update")).toBe(true);
  });

  it("hides everything up to the latest context message", () => {
    const messages: FlowMessage[] = [
      { role: "assistant", content: "Processing starting..." },
      { role: "user", content: [{ type: "text", text: bootstrap }, { type: "file" }] },
      { role: "assistant", content: "Take a look at the model." },
      { role: "user", content: "Make it wider" },
      { role: "assistant", content: "Take a look at the model." },
    ];
    expect(hiddenMessageCount(messages)).toBe(2);
    messages.push({ role: "user", content: update }, { role: "assistant", content: "Take a look." });
    expect(hiddenMessageCount(messages)).toBe(6);
  });

  it("hides nothing before the bootstrap is in", () => {
    expect(hiddenMessageCount([{ role: "assistant", content: "Processing starting..." }])).toBe(0);
  });
});

describe("viewFiles", () => {
  it("names and types each view by the media type of its data URI", async () => {
    const [png, jpeg] = await viewFiles([
      { view: "front", image: "data:image/png;base64,iVBORw0KGgo=" },
      { view: "top", image: "data:image/jpeg;base64,/9j/4A==" },
    ]);
    expect([png.name, png.type]).toEqual(["model-front.png", "image/png"]);
    expect([jpeg.name, jpeg.type]).toEqual(["model-top.jpeg", "image/jpeg"]);
  });

  it("refuses a view that is not an image data URI", async () => {
    await expect(viewFiles([{ view: "front", image: "" }])).rejects.toThrow(/front view is not an image data URI/);
  });
});

describe("instructionPhotoParts", () => {
  const photo = (id: string) => ({ type: "file", mediaType: "image/jpeg", data: `data:image/jpeg;base64,${id}` });
  const said = (text: string, ...photos: string[]): FlowMessage => ({
    role: "user",
    content: [{ type: "text", text }, ...photos.map(photo)],
  });
  const stores = (value: string): FlowMessage => ({
    role: "assistant",
    content: [{ type: "tool-call", toolName: "update_running_doc", input: { key: "forge_instruction", value } }],
  });
  const data = (parts: MessageContentPart[]) => parts.map((p) => p.data);

  it("takes the photos of the request behind the latest instruction, clarifications included", () => {
    const messages: FlowMessage[] = [
      { role: "user", content: [{ type: "text", text: bootstrap }, photo("view")] },
      said("Make it wider", "old"),
      stores("Widen it"),
      { role: "user", content: update },
      said("Round the top like this", "a"),
      { role: "assistant", content: "Which edge?" },
      said("The front one", "b", "c"),
      stores("Round the front edge"),
    ];
    expect(data(instructionPhotoParts(messages))).toEqual(["a", "b", "c"].map((id) => photo(id).data));
  });

  it("stops at an instruction from an earlier request, not at one stored twice in the same turn", () => {
    const messages: FlowMessage[] = [
      said("First", "old"),
      stores("One"),
      said("Second", "new"),
      stores("Two, draft"),
      stores("Two"),
    ];
    expect(data(instructionPhotoParts(messages))).toEqual([photo("new").data]);
  });

  it("is empty without an instruction or without photos", () => {
    expect(instructionPhotoParts([said("Hi", "a")])).toEqual([]);
    expect(instructionPhotoParts([said("Wider"), stores("Widen it")])).toEqual([]);
  });
});

describe("instructionMessage", () => {
  it("says what the attached photos are, and only when there are some", () => {
    expect(instructionMessage("Widen it", 0)).toBe("Widen it");
    expect(instructionMessage("Widen it", 1)).toBe("Widen it\n\nAttached: the photo the user sent with this request.");
    expect(instructionMessage("Widen it", 2)).toContain("the 2 photos");
  });
});
