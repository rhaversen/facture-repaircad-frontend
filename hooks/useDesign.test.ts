import { renderHook, waitFor } from "@testing-library/react";
import { AxiosError, AxiosHeaders } from "axios";
import type { Group } from "three";
import { describe, expect, it, vi } from "vitest";

import { useDesign } from "@/hooks/useDesign";
import type { StreamEvent } from "@/lib/forge";
import type { Design } from "@/lib/types";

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

describe("useDesign", () => {
  it("shows a revision again once a 410's re-read found the design gone", async () => {
    getDesign.mockResolvedValue(design("r1"));
    fetchModel.mockRejectedValueOnce(gone()).mockResolvedValue(new ArrayBuffer(8));
    const scene = {} as Group;
    loadGlb.mockImplementation(async (_id: string, _revision: string, fetch: () => Promise<ArrayBuffer | null>) =>
      (await fetch()) === null ? null : scene,
    );
    const { result, unmount } = renderHook(() => useDesign("d1"));
    await waitFor(() => expect(fetchModel).toHaveBeenCalledTimes(1));
    frames.push({ type: "geometry", geometry: { revision: "r1" } });
    await waitFor(() => expect(result.current.model).toBe(scene));
    expect(fetchModel).toHaveBeenCalledTimes(2);
    unmount();
  });
});
