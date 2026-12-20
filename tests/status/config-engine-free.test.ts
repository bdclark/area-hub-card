// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

const engine = vi.hoisted(() => ({ loads: 0 }));

vi.mock("ha-nunjucks", () => {
  engine.loads += 1;
  return {};
});

describe("configuration parsing", () => {
  it("never loads the template engine", async () => {
    const { parseStatusConfig } = await import("../../src/status/config");
    await import("../../src/status/template/template-item-config");
    await import("../../src/status/visibility-config");
    await import("../../src/status/entity/entity-fields");
    const config = parseStatusConfig({
      type: "custom:area-hub-status",
      items: [
        { type: "entity", entity: "light.a", name: "{{ x }}" },
        { type: "template", entity: "light.a", text: "{{ 1 }}" },
      ],
    });
    expect(config.items).toHaveLength(2);
    expect(engine.loads).toBe(0);
  });
});
