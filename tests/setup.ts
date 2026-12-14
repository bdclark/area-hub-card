import { vi } from "vitest";

// The published package imports JSON without a Node import attribute. Vite
// bundles that entry for browsers; unit tests replace only its rendering edge.
vi.mock("ha-nunjucks", () => ({
  renderTemplate: vi.fn((_hass: unknown, template: string) => template),
}));
