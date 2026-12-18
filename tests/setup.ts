import { vi } from "vitest";

// Most unit tests isolate the CSS rendering boundary. The template-render suite
// opts into the real package and its environment instead.
vi.mock("../src/template-render", () => ({
  renderTemplateValue: vi.fn((_hass: unknown, template: string) => template),
}));
