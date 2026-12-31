/**
 * @durable-agui/react — Week 1 typed placeholder.
 * Hooks (`useDurableRun`, approval UI) arrive in Week 5.
 */
export type {
  AgentEvent,
  EventEnvelope,
  RunStatus,
  SchemaVersion,
} from "@durable-agui/protocol";

export { SCHEMA_VERSION, isValidRunTransition } from "@durable-agui/protocol";

/** Placeholder identity so consumers can feature-detect the package. */
export const DURABLE_AGUI_REACT_VERSION = "0.1.0" as const;
