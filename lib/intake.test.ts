import { describe, expect, it } from "vitest";

import { clarificationMessage, photosSent } from "@/lib/intake";
import type { Annotation, Photo } from "@/lib/types";

describe("photosSent", () => {
  it("counts the image parts of user turns only", () => {
    expect(
      photosSent([
        { role: "assistant", content: "Hello" },
        {
          role: "user",
          content: [
            { type: "text", text: "intake" },
            { type: "file", mediaType: "image/jpeg", data: "data:image/jpeg;base64,AA" },
            { type: "file", mediaType: "image/jpeg", data: "data:image/jpeg;base64,AB" },
          ],
        },
        { role: "assistant", content: [{ type: "user-image", imageId: "x" }] },
        { role: "user", content: "a text-only answer" },
        { role: "user", content: [{ type: "user-image", imageId: "c" }] },
      ]),
    ).toBe(3);
  });
});

describe("clarificationMessage", () => {
  const photo = (id: string) => ({ id }) as Photo;
  const annotations = [{ photoId: "q", label: "Hinge pin" }] as Annotation[];

  it("numbers the photos on from the ones already sent", () => {
    expect(clarificationMessage(" The left one. ", [photo("p"), photo("q")], annotations, 3)).toBe(
      "The left one.\n\nPHOTO 4\nAnnotations: none\n\nPHOTO 5\nAnnotations:\n- Hinge pin",
    );
  });

  it("says the photos are attached when there is no typed answer", () => {
    expect(clarificationMessage("", [photo("p")], [], 0)).toBe(
      "I have attached the requested clarification photos.\n\nPHOTO 1\nAnnotations: none",
    );
  });

  it("is the answer alone without photos", () => {
    expect(clarificationMessage("Steel.", [], [], 2)).toBe("Steel.");
  });
});
