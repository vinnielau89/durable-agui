/**
 * @durable-agui/server — Week 1 placeholder.
 * Concrete stores and SSE transport land in later weeks.
 */
export type { EventStore } from "./stores/interface.js";

/** Placeholder identity so consumers can feature-detect the package. */
export const DURABLE_AGUI_SERVER_VERSION = "0.1.0" as const;
