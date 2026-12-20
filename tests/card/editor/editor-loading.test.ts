// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AreaHubCardEditor } from "../../../src/card/editor/area-hub-card-editor";
import {
  ensureCardForm,
  ensureFeatureEditor,
} from "../../../src/card/features/ha-feature-host";

vi.mock(
  import("../../../src/card/features/ha-feature-host"),
  async (importOriginal) => ({
    ...(await importOriginal()),
    ensureCardForm: vi.fn(async () => {}),
    ensureFeatureEditor: vi.fn(async () => {}),
  }),
);
function deferred() {
  let resolve!: () => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<void>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
function editor() {
  const element = new AreaHubCardEditor();
  element.setConfig({ area: "kitchen" });
  document.body.append(element);
  return element;
}
async function settle(element: AreaHubCardEditor) {
  await new Promise((resolve) => setTimeout(resolve, 0));
  if (element.isConnected) await element.updateComplete;
}
beforeEach(() => {
  vi.mocked(ensureFeatureEditor).mockReset().mockResolvedValue(undefined);
  vi.mocked(ensureCardForm).mockReset().mockResolvedValue(undefined);
});
afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe("editor component loading", () => {
  it("waits for both native components and renders the latest configuration", async () => {
    const form = deferred();
    const features = deferred();
    vi.mocked(ensureCardForm).mockReturnValueOnce(form.promise);
    vi.mocked(ensureFeatureEditor).mockReturnValueOnce(features.promise);
    const element = editor();
    await element.updateComplete;
    expect(element.shadowRoot!.textContent).toContain("Loading feature editor");
    features.resolve();
    await settle(element);
    expect(
      element.shadowRoot!.querySelector("hui-card-features-editor"),
    ).toBeNull();
    element.setConfig({ area: "office", name: "Latest room" });
    form.resolve();
    await settle(element);
    const host = element.shadowRoot!.querySelector(
      "hui-card-features-editor",
    ) as HTMLElement & { context: unknown };
    expect(host.context).toEqual({ area_id: "office", exclude_entities: [] });
  });

  it.each(["success", "failure"])(
    "ignores an earlier load's %s after reconnect",
    async (result) => {
      const first = deferred();
      const second = deferred();
      vi.mocked(ensureFeatureEditor)
        .mockReturnValueOnce(first.promise)
        .mockReturnValueOnce(second.promise);
      const element = editor();
      await element.updateComplete;
      element.remove();
      document.body.append(element);
      second.resolve();
      await settle(element);
      if (result === "success") first.resolve();
      else first.reject(new Error("obsolete failure"));
      await settle(element);
      expect(
        element.shadowRoot!.querySelector("hui-card-features-editor"),
      ).not.toBeNull();
      expect(element.shadowRoot!.textContent).not.toContain("obsolete failure");
    },
  );

  it.each(["success", "failure"])(
    "does not update a detached editor after load %s",
    async (result) => {
      const pending = deferred();
      vi.mocked(ensureFeatureEditor).mockReturnValueOnce(pending.promise);
      const element = editor();
      await element.updateComplete;
      element.remove();
      const update = vi.spyOn(element, "requestUpdate");
      if (result === "success") pending.resolve();
      else pending.reject(new Error("detached load failure"));
      await settle(element);
      expect(update).not.toHaveBeenCalled();
    },
  );

  it("shows a current loading failure and clears it after a successful remount", async () => {
    vi.mocked(ensureFeatureEditor).mockRejectedValueOnce(
      new Error("helper unavailable"),
    );
    const element = editor();
    await settle(element);
    expect(element.shadowRoot!.textContent).toContain("helper unavailable");
    element.remove();
    document.body.append(element);
    await settle(element);
    expect(
      element.shadowRoot!.querySelector("hui-card-features-editor"),
    ).not.toBeNull();
    expect(element.shadowRoot!.textContent).not.toContain("helper unavailable");
  });
});
