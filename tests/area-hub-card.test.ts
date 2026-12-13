// @vitest-environment jsdom

import { describe, expect, it } from "vitest";
import { AreaHubCard } from "../src/area-hub-card";

describe("Area Hub Card scaffold", () => {
  it("registers a card that accepts a minimal area configuration", async () => {
    expect(customElements.get("area-hub-card")).toBe(AreaHubCard);

    const card = document.createElement("area-hub-card") as AreaHubCard;
    document.body.append(card);
    card.setConfig({ area: "kitchen" });
    await card.updateComplete;

    expect(card.shadowRoot?.textContent).toContain("kitchen");
    card.remove();
  });
});
