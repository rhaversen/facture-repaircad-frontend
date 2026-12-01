export const BUILD_LABEL = "v2.0 -- Next.js port";

const isDev = process.env.NODE_ENV === "development";

/*
  Chat models, one per backend per environment, selected in this single table.
  The flow model must be vision-capable (the intake uploads photos as
  multimodal file parts) AND tool-capable (the pipeline agent is tool-driven).
  Dev runs both backends on GLM-5.3-Flash-high. Production routes through
  OpenRouter: Gemini Flash for flow, GPT-6.1 Sol for Forge.
*/
const CHAT_MODELS = isDev
  ? { flow: "GLM-5.3-Flash-high", forge: "GLM-5.3-Flash-high" }
  : { flow: "google/gemini-3.8-flash", forge: "openai/gpt-6.1-sol" };

export const FLOW_MODEL = CHAT_MODELS.flow;
export const FORGE_MODEL = CHAT_MODELS.forge;

// Reasoning effort sent with every Forge chat request.
export const FORGE_REASONING_EFFORT = "low";
