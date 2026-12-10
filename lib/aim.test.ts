import { describe, expect, it } from "vitest";

import { facingEdge, headingFor, inTriangle } from "./aim";

// A viewport left of the parameter list, as on a wide screen.
const viewport = { left: 0, top: 100, right: 400, bottom: 500 };

describe("facingEdge", () => {
  it("is the near side edge for a point beside the target", () => {
    expect(facingEdge(viewport, { x: 600, y: 50 })).toEqual([
      { x: 400, y: 100 },
      { x: 400, y: 500 },
    ]);
  });

  it("is the bottom edge for a point below it, as on a narrow screen", () => {
    expect(facingEdge(viewport, { x: 200, y: 700 })).toEqual([
      { x: 0, y: 500 },
      { x: 400, y: 500 },
    ]);
  });
});

describe("inTriangle", () => {
  const [a, b, c] = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 10 }];

  it("takes inner points and points on an edge or corner", () => {
    expect(inTriangle({ x: 2, y: 2 }, a, b, c)).toBe(true);
    expect(inTriangle({ x: 5, y: 0 }, a, b, c)).toBe(true);
    expect(inTriangle(a, a, b, c)).toBe(true);
  });

  it("refuses points outside", () => {
    expect(inTriangle({ x: 6, y: 6 }, a, b, c)).toBe(false);
    expect(inTriangle({ x: -1, y: 2 }, a, b, c)).toBe(false);
  });
});

describe("headingFor", () => {
  const from = { x: 600, y: 300 };

  it("keeps a pointer moving toward the viewport", () => {
    expect(headingFor(viewport, from, { x: 580, y: 310 })).toBe(true);
    // a steep move, still inside the triangle's spread
    expect(headingFor(viewport, from, { x: 570, y: 325 })).toBe(true);
  });

  it("drops a pointer that turns along the list or away", () => {
    expect(headingFor(viewport, from, { x: 600, y: 330 })).toBe(false);
    expect(headingFor(viewport, from, { x: 620, y: 300 })).toBe(false);
  });

  it("keeps a pointer that has not moved", () => {
    expect(headingFor(viewport, from, from)).toBe(true);
  });
});
