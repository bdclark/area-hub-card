import { vi } from "vitest";

// Most unit tests isolate the CSS rendering boundary. The template-render suite
// opts into the real package and its environment instead. Only the renderer is
// replaced; the module's other exports stay real.
vi.mock("../src/template-render", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/template-render")>()),
  renderTemplateValue: vi.fn((_hass: unknown, template: string) => template),
}));
