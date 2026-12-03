export interface FlowRun {
  _id: string;
  pipelineId: string;
  status: "running" | "idle" | "failed" | string;
  currentNodeId?: string | null;
  runningDoc?: RunningDoc;
  createdAt?: string;
  updatedAt?: string;
}

export interface RunningDoc {
  forge_handoff_1?: string;
  forge_handoff_2?: string;
  forge_handoff_3?: string;
  fabrication_design_intent?: string;
  forge_instruction?: string;
  final_guidance?: string;
  /** JSON string holding a plain asset-id array: `["dah0a8ef0", ...]`, as
      stored by the run's photo-handoff node. The listed ids are the photos
      sent to Forge. */
  forge_reference_photos?: string;
  [key: string]: unknown;
}

export type MessageContentPart = {
  type: string;
  text?: string;
  [key: string]: unknown;
};

export interface FlowMessage {
  role: "user" | "assistant" | string;
  content: string | MessageContentPart[];
}

export type Unit = "mm" | "cm" | "in";

export interface NormalizedBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Photo {
  id: string;
  file: File;
  previewUrl: string;
}

export interface Annotation {
  id: string;
  photoId: string;
  label: string;
  color: string;
  box: NormalizedBox;
  sizeReference: { knownDimension: number; unit: Unit } | null;
}

/* One calibration handle on a Forge design. min/max are always concrete. */
export interface Parameter {
  name: string;
  description: string;
  kind: "length" | "angle" | "scalar" | "integer";
  /** "mm" for lengths, "deg" for angles, "" for unitless scalars. */
  unit: string;
  default: number;
  min: number;
  max: number;
  value: number;
  set: boolean;
}

/** One end of a guide, tied to the part it seats against. */
export interface GuideEnd {
  world: [number, number, number];
  part: string | null;
}

/* Dimension guides per parameter, in millimeters in the design's Z-up world. */
export type Guide =
  | { kind: "distance"; param: string; from: GuideEnd; to: GuideEnd; measured: number }
  | {
      kind: "angle";
      param: string;
      from: GuideEnd;
      vertex: GuideEnd;
      to: GuideEnd;
      measured: number;
    };

/** The design's model: the latest revision that output one, kept while
    later revisions output none. While the model is not made yet, the
    summary is its revision alone. */
export type GeometrySummary = { revision: string } | BuiltGeometry;

/** The summary of a model that is made. */
export interface BuiltGeometry {
  /** The revision the model was built from (compiler, source and values);
      its GLB is GET /designs/:id/revisions/:revision/model.glb. */
  revision: string;
  /** The GLB's size before the server's gzip compression. */
  bytes: number;
  parts: number;
  triangles: number;
  /** Bounds in mm, Z up. */
  min: [number, number, number];
  max: [number, number, number];
  guides: Guide[];
  /** The build's report withheld nothing. */
  ok: boolean;
  /** Report entries that withheld geometry. */
  errors: number;
  /** ISO timestamp of when the build produced this geometry. */
  builtAt: string;
}

/** GET /designs/:id */
export interface Design {
  _id: string;
  /** The current revision; the model may be an earlier one's
      (geometry.revision) while this one outputs none. */
  revision: string;
  parameters: Parameter[];
  /** Null until a build has produced geometry. */
  geometry: GeometrySummary | null;
}
