import type { Agent, Model } from "@sdk-e/sawhorse-agents";
import { fakeModel, type FakeModel } from "@sdk-e/sawhorse-agents/test";

/** Replaces the model of an agent, whatever its file names. */
export const answersFor = (agent: Agent, model: Model): void => {
  const how = { configurable: true, enumerable: true, writable: true };
  Object.defineProperty(agent, "model", { ...how, value: model });
};

/** What this agent's model says from now on, in order, instead of a real one: words, `{ tool, input }`, or a function that is asked each time. `calls` of what it gives shows what the model got to read. */
export function fake(agent: Agent, replies: Parameters<typeof fakeModel>[0]): FakeModel {
  const model = fakeModel(replies);
  answersFor(agent, model);
  return model;
}
