import type { VoiceOptions } from "@sdk-e/sawhorse-voice";

/** It hears the same every time: the trial asks no company for a model. */
export const ear: VoiceOptions["hear"] = {
  specificationVersion: "v4",
  provider: "trial",
  modelId: "ear",
  doGenerate: async () => ({
    text: "On your marks.",
    segments: [],
    language: undefined,
    durationInSeconds: undefined,
    warnings: [],
    response: { timestamp: new Date(), modelId: "ear" },
  }),
};
