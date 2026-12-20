import { expect } from "@playwright/test";
import { test } from "./test-session.ts";
import { dashboardUrl, readSession } from "../../dev/ha/session.ts";

// Budget from the requirements: with 30 mixed items and frequent state
// updates, no feature update takes more than 16 ms.
const budgetMs = 16;
const warmUps = 20;
const updates = 300;

const entityPool = [
  "light.harness_light",
  "switch.harness_switch",
  "binary_sensor.harness_a_door",
  "binary_sensor.harness_z_door",
  "binary_sensor.harness_motion",
  "sensor.harness_temperature_a",
  "sensor.harness_temperature_b",
  "input_number.harness_humidity",
  "sensor.harness_power_a",
  "sensor.harness_power_b",
];

/** Ten entity items, ten template items, and ten items with conditions. */
function mixedItems() {
  const items: Record<string, unknown>[] = [];
  entityPool.forEach((entity, index) =>
    items.push({
      type: "entity",
      entity,
      ...(index % 2 ? { state_content: "state" } : {}),
    }),
  );
  entityPool.forEach((entity, index) =>
    items.push({
      type: "template",
      entity,
      name: "{{ state_attr(entity, 'friendly_name') }}",
      icon: "{{ 'mdi:flash' if states(entity) | float(0) > 20 else 'mdi:flash-off' }}",
      text: "{{ state_translated(entity) }}",
      active: `{{ states(entity) | float(0) > ${15 + index} }}`,
      color: "{{ 'red' if is_state('light.harness_light', 'on') else 'blue' }}",
    }),
  );
  entityPool.forEach((entity, index) =>
    items.push({
      type: "entity",
      entity,
      state_content: "state",
      hide_when_inactive: index % 3 === 0,
      visibility: [
        {
          condition: "or",
          conditions: [
            { condition: "state", state_not: "unavailable" },
            {
              condition: "numeric_state",
              entity: "sensor.harness_temperature_a",
              above: 10,
            },
          ],
        },
      ],
    }),
  );
  return items;
}

test("30 mixed items update within the per-update budget", async ({ page }) => {
  const session = readSession();
  await page.goto(dashboardUrl(session));
  await expect(page.locator("area-hub-card .primary").first()).toBeVisible();
  await page.waitForFunction(() => customElements.get("area-hub-status"));

  const report = await page.evaluate(
    async ({ items, warmUps, updates }) => {
      type Hass = { states: Record<string, { state: string }> } & Record<
        string,
        unknown
      >;
      const root = document.querySelector("home-assistant") as HTMLElement & {
        hass: Hass;
      };
      const feature = document.createElement(
        "area-hub-status",
      ) as HTMLElement & {
        hass: Hass;
        context: unknown;
        setConfig(config: unknown): void;
        updateComplete: Promise<boolean>;
      };
      feature.setConfig({ type: "custom:area-hub-status", items });
      feature.context = { area_id: "kitchen", exclude_entities: [] };
      document.body.prepend(feature);

      // Real Home Assistant replaces only the changed entity's state object
      // and the `states` map. Every update here changes the readings that the
      // templates and conditions read, so every item recomputes and several
      // redraw.
      const base = root.hass;
      const live = { ...base.states } as Record<string, unknown>;
      const changing = [
        "sensor.harness_temperature_a",
        "sensor.harness_temperature_b",
        "input_number.harness_humidity",
        "sensor.harness_power_a",
      ] as const;
      const nextHass = (step: number) => {
        const entity = changing[step % changing.length]!;
        const previous = live[entity] as {
          attributes: Record<string, unknown>;
        };
        live[entity] = {
          ...previous,
          state: String(10 + ((step * 7) % 25)),
          last_updated: new Date().toISOString(),
        };
        return { ...base, states: { ...live } } as Hass;
      };

      feature.hass = nextHass(0);
      await feature.updateComplete;
      const rendered = feature.shadowRoot!.querySelectorAll(".item").length;

      let frames = 0;
      let slowFrames = 0;
      let worstFrame = 0;
      let last = performance.now();
      let running = true;
      const tick = (now: number) => {
        const gap = now - last;
        last = now;
        frames++;
        worstFrame = Math.max(worstFrame, gap);
        if (gap > 33) slowFrames++;
        if (running) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);

      const samples: number[] = [];
      for (let step = 1; step <= warmUps + updates; step++) {
        const hass = nextHass(step);
        const start = performance.now();
        feature.hass = hass;
        await feature.updateComplete;
        const elapsed = performance.now() - start;
        if (step > warmUps) samples.push(elapsed);
        // Pace the updates like a busy instance, and let frames run between.
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      running = false;
      feature.remove();

      const sorted = [...samples].sort((a, b) => a - b);
      const at = (fraction: number) =>
        sorted[
          Math.min(sorted.length - 1, Math.floor(sorted.length * fraction))
        ]!;
      return {
        itemsConfigured: items.length,
        itemsRendered: rendered,
        updates: samples.length,
        medianMs: at(0.5),
        p95Ms: at(0.95),
        p99Ms: at(0.99),
        maxMs: sorted[sorted.length - 1]!,
        frames,
        slowFrames,
        worstFrameMs: worstFrame,
        userAgent: navigator.userAgent,
      };
    },
    { items: mixedItems(), warmUps, updates },
  );

  console.log(`STATUS_UPDATE_COST ${JSON.stringify(report)}`);
  expect(report.itemsConfigured).toBe(30);
  expect(report.itemsRendered).toBeGreaterThan(20);
  expect(report.maxMs).toBeLessThan(budgetMs);
});
