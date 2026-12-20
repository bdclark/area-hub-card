// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { AreaHubCard } from "../../src/card/area-hub-card";

afterEach(() => document.body.replaceChildren());

it("reselects entities after device, registry, exclusion, and area changes", async () => {
  const card = new AreaHubCard();
  const hass = {
    areas: { kitchen: { name: "Kitchen" }, office: { name: "Office" } },
    devices: { lamp: { area_id: "office" } },
    entities: {
      "light.a": { device_id: "lamp" },
      "sensor.a": { area_id: "kitchen" },
      "binary_sensor.a": { area_id: "kitchen" },
      "sensor.office": { area_id: "office" },
    },
    states: {
      "light.a": { state: "on", attributes: {} },
      "sensor.a": { state: "20", attributes: { device_class: "temperature" } },
      "binary_sensor.a": {
        state: "on",
        attributes: { device_class: "motion" },
      },
      "sensor.office": {
        state: "30",
        attributes: { device_class: "temperature" },
      },
    },
  };
  card.hass = hass;
  card.setConfig({ area: "kitchen", alert_classes: ["motion"] });
  document.body.append(card);
  await card.updateComplete;
  const active = () =>
    card
      .shadowRoot!.querySelector(".icon-target")!
      .classList.contains("active");
  expect(active()).toBe(false);
  card.hass = { ...hass, devices: { lamp: { area_id: "kitchen" } } };
  await card.updateComplete;
  expect(active()).toBe(true);
  card.hass = {
    ...hass,
    entities: {
      ...hass.entities,
      "sensor.a": { area_id: "kitchen", hidden_by: "user" },
      "binary_sensor.a": { area_id: "kitchen", entity_category: "diagnostic" },
    },
  };
  await card.updateComplete;
  expect(card.shadowRoot!.querySelector(".secondary")).toBeNull();
  expect(card.shadowRoot!.querySelector(".alert-badge")).toBeNull();
  card.hass = hass;
  card.setConfig({ area: "office" });
  await card.updateComplete;
  expect(active()).toBe(true);
  expect(card.shadowRoot!.querySelector(".secondary")!.textContent).toBe("30");
  card.setConfig({
    area: "office",
    exclude_entities: ["sensor.office", "light.a"],
  });
  await card.updateComplete;
  expect(active()).toBe(false);
  expect(card.shadowRoot!.querySelector(".secondary")).toBeNull();
});

it("scans the registry once per room and refreshes a dense list after state changes", async () => {
  const rooms = 40;
  const areas = Object.fromEntries(
    Array.from({ length: rooms }, (_, i) => [
      `room_${i}`,
      { name: `Room ${i}` },
    ]),
  );
  const entries: Record<string, unknown> = {};
  const states: Record<
    string,
    { state: string; attributes: Record<string, unknown> }
  > = {};
  for (let room = 0; room < rooms; room++) {
    for (let sensor = 0; sensor < 40; sensor++) {
      const id = `sensor.room_${room}_${sensor}`;
      entries[id] = { area_id: `room_${room}` };
      states[id] = {
        state: "20",
        attributes: { device_class: "temperature", unit_of_measurement: "°C" },
      };
    }
    for (const domain of ["light", "binary_sensor"]) {
      const id = `${domain}.room_${room}`;
      entries[id] = { area_id: `room_${room}` };
      states[id] = { state: "off", attributes: { device_class: "motion" } };
    }
  }
  let scans = 0;
  const entities = new Proxy(entries, {
    ownKeys(target) {
      scans++;
      return Reflect.ownKeys(target);
    },
  });
  const hass = { areas, entities, states, devices: {} };
  const cards = Array.from({ length: rooms }, (_, room) => {
    const card = new AreaHubCard();
    card.setConfig({ area: `room_${room}`, alert_classes: ["motion"] });
    card.hass = hass;
    document.body.append(card);
    return card;
  });
  const start = performance.now();
  await Promise.all(cards.map((card) => card.updateComplete));
  const initialScans = scans;
  scans = 0;
  const next = {
    ...hass,
    states: Object.fromEntries(
      Object.entries(states).map(([id, state]) => [
        id,
        { ...state, state: id.startsWith("sensor.") ? "25" : "on" },
      ]),
    ),
  };
  const updateStart = performance.now();
  cards.forEach((card) => {
    card.hass = next;
  });
  await Promise.all(cards.map((card) => card.updateComplete));
  if (process.env.AREA_HUB_PROFILE)
    console.info(
      JSON.stringify({
        rooms,
        entities: Object.keys(entries).length,
        initialScans,
        updateScans: scans,
        initialMs: updateStart - start,
        updateMs: performance.now() - updateStart,
      }),
    );
  expect(initialScans).toBe(rooms);
  expect(scans).toBe(rooms);
  for (const card of cards) {
    expect(card.shadowRoot!.querySelector(".secondary")!.textContent).toBe(
      "25 °C",
    );
    expect(
      card
        .shadowRoot!.querySelector(".icon-target")!
        .classList.contains("active"),
    ).toBe(true);
    expect(card.shadowRoot!.querySelector(".alert-badge")).not.toBeNull();
  }
});
