import { AxiosError, AxiosHeaders } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { atCurrentRevision } from "@/lib/forge";
import type { Design } from "@/lib/types";

/* Forge as far as these reads ask it: its GETs. */
const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("axios", async (importOriginal) => {
  const actual = await importOriginal<typeof import("axios")>();
  return { ...actual, default: { ...actual.default, create: () => ({ get }) } };
});

const answer = (status: number): AxiosError => {
  const config = { headers: new AxiosHeaders() };
  return new AxiosError("Forge answered", String(status), config, null, {
    status,
    statusText: "",
    headers: {},
    config,
    data: {},
  });
};

const design = (revision: string): Design => ({
  _id: "d1",
  revision,
  parameters: [],
  geometry: { revision },
});

/* GET /designs/d1 answers these designs in turn. */
const designs = (...revisions: string[]) => {
  for (const revision of revisions) get.mockResolvedValueOnce({ data: { design: design(revision) } });
};

/* A read of a revision that answers 410 unless it is `current`. */
const readAt = (current: string) => async (d: Design) => {
  if (d.revision !== current) throw answer(410);
  return d.revision;
};

describe("atCurrentRevision", () => {
  beforeEach(() => get.mockReset());

  it("reads at the revision the caller holds without reading the design", async () => {
    expect(await atCurrentRevision("d1", readAt("r1"), async () => "held")).toBe("held");
    expect(get).not.toHaveBeenCalled();
  });

  it("reads the design again when the revision held is gone, and reads at the one it names", async () => {
    designs("r2");
    const read = await atCurrentRevision("d1", readAt("r2"), async () => {
      throw answer(410);
    });
    expect(read).toBe("r2");
    expect(get).toHaveBeenCalledTimes(1);
  });

  it("reads the design first when the caller holds no revision, and again while it keeps moving on", async () => {
    designs("r1", "r2", "r3");
    expect(await atCurrentRevision("d1", readAt("r3"))).toBe("r3");
    expect(get).toHaveBeenCalledTimes(3);
  });

  it("gives up with the 410 after a few re-reads", async () => {
    designs("r1", "r2", "r3", "r4", "r5");
    await expect(atCurrentRevision("d1", readAt("never"))).rejects.toMatchObject({ response: { status: 410 } });
    expect(get).toHaveBeenCalledTimes(4);
  });

  it("is null when the design itself is gone", async () => {
    get.mockRejectedValueOnce(answer(404));
    expect(await atCurrentRevision("d1", readAt("r1"), async () => {
      throw answer(410);
    })).toBeNull();
  });

  it("rejects at once with any other failure", async () => {
    await expect(atCurrentRevision("d1", readAt("r1"), async () => {
      throw answer(500);
    })).rejects.toMatchObject({ response: { status: 500 } });
    expect(get).not.toHaveBeenCalled();
  });
});
