import { vi } from "vitest";

// Most unit tests isolate the CSS rendering boundary. The template-render suite
// opts into the real package and its environment instead. Only the renderer is
// replaced; the module's other exports stay real. The package itself is stubbed
// too: importing it starts a polling timer for a Home Assistant root that can
// fire after a test's DOM is torn down. Suites that need it call
// `vi.unmock("ha-nunjucks")`.
vi.mock("ha-nunjucks", () => ({}));
vi.mock("../src/shared/template-render", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/shared/template-render")>()),
  renderTemplateValue: vi.fn((_hass: unknown, template: string) => template),
}));
