// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";

vi.unmock("../../src/shared/template-render");
vi.unmock("ha-nunjucks");
// The real package polls for a connected Home Assistant root; these tests use
// its environment directly, as the renderer suite does.
vi.hoisted(() => vi.useFakeTimers());

import type { AreaHubStatus } from "../../src/status/area-hub-status";
import { makeHass, stateObject } from "../shared/hass-fixture";

beforeAll(async () => {
  await import("../../src/status/area-hub-status");
});
afterEach(() => document.body.replaceChildren());
afterAll(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
});

it("builds the state map once per update and redraws nothing when the view is unchanged", async () => {
  const base = makeHass([
    stateObject("sensor.a", "1"),
    stateObject("sensor.b", "2"),
  ]);
  let builds = 0;
  const countStates = (states: Record<string, unknown>) =>
    new Proxy(states, {
      ownKeys(target) {
        builds++;
        return Reflect.ownKeys(target);
      },
    });
  const element = document.createElement("area-hub-status") as AreaHubStatus;
  document.body.append(element);
  element.setConfig({
    type: "custom:area-hub-status",
    items: Array.from({ length: 4 }, (_, i) => ({
      type: "template",
      name: "{{ _states.sensor.a.state }}",
      text: "{{ _states.sensor.a.state }}-{{ _states.sensor.b.state }}",
      active: "{{ _states.sensor.a.state == '1' }}",
      icon: `{{ 'mdi:numeric-${i}' }}`,
    })),
  });
  element.hass = { ...base, states: countStates(base.states) };
  await element.updateComplete;
  expect(builds).toBe(1);
  const chips = [...element.shadowRoot!.querySelectorAll(".chip-text")];
  expect(chips.map((chip) => chip.textContent)).toEqual(Array(4).fill("1-2"));

  builds = 0;
  const render = vi.spyOn(
    element as unknown as { render(): unknown },
    "render",
  );
  const unrelated = {
    ...base.states,
    "sensor.z": stateObject("sensor.z", "9"),
  };
  element.hass = { ...base, states: countStates(unrelated) };
  await element.updateComplete;
  expect(builds).toBe(1);
  expect(render).not.toHaveBeenCalled();
});
