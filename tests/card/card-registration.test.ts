// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { version } from "../../package.json";
import { parseConfig } from "../../src/card/config";

beforeEach(() => {
  vi.resetModules();
  delete window.customCards;
});
afterEach(() => {
  vi.restoreAllMocks();
  delete window.customCards;
});

test("logs the installed version once when the card registers", async () => {
  const info = vi.spyOn(console, "info").mockImplementation(() => {});

  await import("../../src/card/area-hub-card");
  vi.resetModules();
  await import("../../src/card/area-hub-card");

  expect(info).toHaveBeenCalledExactlyOnceWith(
    `%cAREA-HUB-CARD%c v${version}`,
    expect.any(String),
    "",
  );
});

test("advertises the card to the picker while preserving other custom cards", async () => {
  const other = { type: "other-card", name: "Other card" };
  window.customCards = [other];
  await import("../../src/card/area-hub-card");
  expect(window.customCards).toEqual([
    other,
    {
      type: "area-hub-card",
      name: "Area Hub Card",
      description: "Area navigation, status, and controls.",
      preview: true,
      documentationURL: "https://github.com/bdclark/area-hub-card#readme",
    },
  ]);
});

test("registers only one picker entry when the module is evaluated again", async () => {
  await import("../../src/card/area-hub-card");
  vi.resetModules();
  await import("../../src/card/area-hub-card");
  expect(
    window.customCards?.filter((card) => card.type === "area-hub-card"),
  ).toHaveLength(1);
});

test("picker defaults select an existing area and pass card validation", async () => {
  const { AreaHubCard } = await import("../../src/card/area-hub-card");
  const config = AreaHubCard.getStubConfig({
    areas: { kitchen: { name: "Kitchen" } },
  });
  expect(config).toEqual({ area: "kitchen" });
  expect(() => parseConfig(config)).not.toThrow();
});
