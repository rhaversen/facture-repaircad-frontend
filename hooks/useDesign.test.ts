import { renderHook, waitFor } from "@testing-library/react";
import { AxiosError, AxiosHeaders } from "axios";
import type { Group } from "three";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useDesign } from "@/hooks/useDesign";
import type { StreamEvent } from "@/lib/forge";
import type { BuiltGeometry, Design, Guide } from "@/lib/types";

/* Forge as far as the hook asks it: the design, its stream and its models.
   A read at a revision that answers 410 finds the design gone on its
   re-read. */
const { getDesign, fetchModel, loadGlb, frames } = vi.hoisted(() => ({
  getDesign: vi.fn(),
  fetchModel: vi.fn(),
  loadGlb: vi.fn(),
  frames: { push: (_event: StreamEvent): void => {} },
}));
vi.mock("@/lib/forge", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/forge")>();
  return {
    ...actual,
    getDesign,
    fetchModel,
    atCurrentRevision: async <T>(_id: string, _read: unknown, held: () => Promise<T>) => {
      try {
        return await held();
      } catch {
        return null;
      }
    },
    designStream: async function* (_id: string, signal: AbortSignal) {
      const queued: StreamEvent[] = [];
      let wake = () => {};
      frames.push = (event) => {
        queued.push(event);
        wake();
      };
      while (!signal.aborted) {
        const event = queued.shift();
        if (event !== undefined) yield event;
        else await new Promise<void>((resolve) => (wake = resolve));
      }
    },
  };
});
vi.mock("@/lib/glb", () => ({ loadGlb }));

const gone = (): AxiosError => {
  const config = { headers: new AxiosHeaders() };
  return new AxiosError("Forge answered", "410", config, null, {
    status: 410,
    statusText: "",
    headers: {},
    config,
    data: {},
  });
};

const design = (revision: string): Design => ({ _id: "d1", revision, parameters: [], geometry: { revision } });

const end = { world: [0, 0, 0] as [number, number, number], part: null };
const guides: Guide[] = [{ kind: "distance", param: "width", from: end, to: end, measured: 40 }];
const built = (revision: string): BuiltGeometry => ({
  revision,
  bytes: 8,
  parts: 1,
  triangles: 12,
  min: [0, 0, 0],
  max: [40, 40, 10],
  guides,
  ok: true,
  errors: 0,
  builtAt: "2026-12-04T00:00:00.000Z",
});

const showsGlb = (scene: Group) =>
  loadGlb.mockImplementation(async (_id: string, _revision: string, fetch: () => Promise<ArrayBuffer | null>) =>
    (await fetch()) === null ? null : scene,
  );

describe("useDesign", () => {
  beforeEach(() => vi.resetAllMocks());

  it("shows a revision again once a 410's re-read found the design gone", async () => {
    getDesign.mockResolvedValue(design("r1"));
    fetchModel.mockRejectedValueOnce(gone()).mockResolvedValue(new ArrayBuffer(8));
    const scene = {} as Group;
    showsGlb(scene);
    const { result, unmount } = renderHook(() => useDesign("d1"));
    await waitFor(() => expect(fetchModel).toHaveBeenCalledTimes(1));
    frames.push({ type: "geometry", geometry: { revision: "r1" } });
    await waitFor(() => expect(result.current.model).toBe(scene));
    expect(fetchModel).toHaveBeenCalledTimes(2);
    unmount();
  });

  it("reads the guides once the model of a summary naming its revision alone is loaded", async () => {
    getDesign.mockResolvedValueOnce(design("r2")).mockResolvedValue({ ...design("r2"), geometry: built("r2") });
    fetchModel.mockResolvedValue(new ArrayBuffer(8));
    const scene = {} as Group;
    showsGlb(scene);
    const { result, unmount } = renderHook(() => useDesign("d1"));
    await waitFor(() => expect(result.current.guides).toEqual(guides));
    expect(result.current.model).toBe(scene);
    unmount();
  });

  it("reads no guides for a summary naming its revision alone whose revision outputs no model", async () => {
    getDesign.mockResolvedValue(design("r3"));
    fetchModel.mockResolvedValue(null);
    showsGlb({} as Group);
    const { result, unmount } = renderHook(() => useDesign("d1"));
    await waitFor(() => expect(loadGlb).toHaveBeenCalledTimes(1));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(getDesign).toHaveBeenCalledTimes(1);
    expect(result.current.model).toBeNull();
    unmount();
  });
});
