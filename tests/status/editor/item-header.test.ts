import { describe, expect, it } from "vitest";
import {
  acceptItemYaml,
  itemDocsUrl,
} from "../../../src/status/editor/item-header";

describe("itemDocsUrl", () => {
  it("links each item type to its own section", () => {
    expect(itemDocsUrl("entity")).toMatch(/configuration\.md#entity-items$/);
    expect(itemDocsUrl("template")).toMatch(
      /configuration\.md#template-items$/,
    );
  });

  it("falls back to the item types section for other or missing types", () => {
    for (const type of ["area", "", undefined, 3])
      expect(itemDocsUrl(type)).toMatch(/configuration\.md#item-types$/);
  });
});

describe("acceptItemYaml", () => {
  it("keeps any mapping, including settings the controls cannot show", () => {
    const item = { type: "entity", entity: "light.a", unknown_key: [1] };
    expect(acceptItemYaml({ value: item, isValid: true })).toEqual({ item });
    expect(acceptItemYaml({ value: {} })).toEqual({ item: {} });
  });

  it("rejects text that does not parse, using the editor's message", () => {
    expect(
      acceptItemYaml({ value: { a: 1 }, isValid: false, errorMsg: "Bad line" }),
    ).toEqual({ error: "Bad line" });
    expect(acceptItemYaml({ isValid: false, errorMsg: "  " })).toEqual({
      error: "The YAML is not valid",
    });
  });

  it("rejects text that is not a mapping", () => {
    for (const value of [undefined, null, "text", 4, ["a"]])
      expect(acceptItemYaml({ value, isValid: true })).toEqual({
        error: "An item must be a mapping of settings",
      });
  });
});
