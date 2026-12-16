// Development-only dashboard panel. Uses the installed production card and HA features.
const properties = [
  ["primary-font-size", ".primary", "fontSize", "18px", "red"],
  ["primary-font-weight", ".primary", "fontWeight", "600", "no-weight"],
  ["primary-color", ".primary", "color", "rgb(0, 136, 204)", "16px"],
  ["secondary-font-size", ".secondary", "fontSize", "16px", "red"],
  ["secondary-font-weight", ".secondary", "fontWeight", "600", "no-weight"],
  ["secondary-color", ".secondary", "color", "rgb(0, 136, 204)", "16px"],
  ["icon-size", ".icon-target ha-icon", "--mdc-icon-size", "30px", "red"],
  ["icon-container-size", ".icon-target", "width", "44px", "red"],
  ["main-row-min-height", ".main", "minHeight", "72px", "red"],
  [
    "background",
    "ha-card",
    "backgroundImage",
    "linear-gradient(rgb(255, 0, 0), rgb(0, 0, 255))",
    "bad-background",
  ],
  ["border-color", "ha-card", "borderTopColor", "rgb(255, 0, 0)", "16px"],
];
const button = (height) => ({
  type: "custom:service-call",
  ...(height
    ? {
        styles: `:host { --feature-height: ${height}px; height: ${height}px; }`,
      }
    : {}),
  entries: [
    {
      type: "button",
      entity_id: "light.harness_light",
      icon: "mdi:lightbulb",
      label: "Light",
      tap_action: {
        action: "perform-action",
        perform_action: "light.toggle",
        target: { entity_id: "light.harness_light" },
      },
    },
  ],
});
// Only state snapshots change during checks. Registry icons are seeded through
// HA's API so both hass-based and context-based native icon resolvers see them.
const iconHass = (hass, id) => {
  const attributes = { ...hass.states[id]?.attributes };
  delete attributes.icon;
  return {
    ...hass,
    states: {
      ...hass.states,
      [id]: { ...hass.states[id], entity_id: id, state: "on", attributes },
    },
  };
};
function descendants(root) {
  const elements = [...root.querySelectorAll("*")];
  return elements.flatMap((el) => [
    el,
    ...(el.shadowRoot ? descendants(el.shadowRoot) : []),
  ]);
}

export async function waitForRendered(...cards) {
  const deadline = performance.now() + 5000;
  const bounded = async (promise) => {
    let timer;
    try {
      await Promise.race([
        promise,
        new Promise((_, reject) => {
          timer = setTimeout(
            () => reject(new Error("Timed out waiting for fixture rendering")),
            Math.max(0, deadline - performance.now()),
          );
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  };
  while (performance.now() < deadline) {
    const before = cards.flatMap((card) => [
      card,
      ...descendants(card.shadowRoot ?? card),
    ]);
    await bounded(Promise.all(before.map((el) => el.updateComplete)));
    await bounded(new Promise((resolve) => requestAnimationFrame(resolve)));
    const after = cards.flatMap((card) => [
      card,
      ...descendants(card.shadowRoot ?? card),
    ]);
    // Native cards animate border/theme changes after their Lit update finishes.
    // Wait for finite animations; an unrelated looping indicator must not block checks.
    const animations = [
      ...new Set(after.flatMap((el) => el.getAnimations?.() ?? [])),
    ].filter(
      (animation) =>
        animation.playState === "running" &&
        Number.isFinite(animation.effect?.getComputedTiming().endTime),
    );
    if (animations.length) {
      await bounded(
        Promise.all(
          animations.map((animation) => animation.finished.catch(() => {})),
        ),
      );
      continue;
    }
    const slotsReady = cards.every(
      (card) =>
        card.shadowRoot &&
        [...card.shadowRoot.querySelectorAll(".slot")].every(
          (slot) =>
            slot
              .querySelector("hui-card-features")
              ?.shadowRoot?.querySelector("hui-card-feature") ||
            slot.querySelector(".feature-error"),
        ),
    );
    if (
      slotsReady &&
      before.length === after.length &&
      before.every((el, index) => el === after[index]) &&
      after.every((el) => !el.isUpdatePending)
    )
      return;
  }
  throw new Error("Timed out waiting for fixture rendering");
}

export class Verification extends HTMLElement {
  setConfig() {}
  set hass(value) {
    this._hass = value;
    if (this.running) return;
    for (const card of this.cards ?? []) card.hass = value;
    for (const { card, entityId } of this.iconCases ?? [])
      card.hass = iconHass(value, entityId);
    if (!this.ready) this.mount();
  }
  async mount() {
    this.ready = true;
    await customElements.whenDefined("area-hub-card");
    this.innerHTML = `<style>
      area-hub-verification { display:block; padding:16px; box-sizing:border-box; }
      area-hub-verification .fixtures { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr)); gap:16px; }
      area-hub-verification section { min-width:0; }
      area-hub-verification area-hub-card { display:block; }
      area-hub-verification button,area-hub-verification select { margin:8px; padding:8px; }
      area-hub-verification pre { white-space:pre-wrap; }
    </style><h1>Visual acceptance</h1><p>Real Home Assistant state and installed features. Checks wait for native features to finish rendering. Use browser zoom and Home Assistant theme controls for visual checks.</p>
    <button id="checks">Run computed checks</button><label>Fixture width <select id="width"><option value="100%">Full</option><option value="320px">320 px</option><option value="240px">240 px</option></select></label><pre role="status">Ready</pre><div class="fixtures"></div>`;
    this.cards = [];
    this.cases = [];
    const root = this.querySelector(".fixtures");
    this.add = (name, config = {}, inherited = {}) => {
      const section = document.createElement("section");
      const heading = document.createElement("h2");
      heading.textContent = name;
      const container = document.createElement("div");
      for (const [key, value] of Object.entries(inherited))
        container.style.setProperty(key, value);
      const card = document.createElement("area-hub-card");
      card.setConfig({
        type: "custom:area-hub-card",
        area: "kitchen",
        name,
        ...config,
      });
      card.hass = this._hass;
      container.append(card);
      section.append(heading, container);
      root.append(section);
      this.cards.push(card);
      return { card, container };
    };
    const longName =
      "A very long Kitchen name that should truncate without wrapping";
    this.add(longName, {
      alert_classes: ["door", "motion"],
      tap_action: {
        action: "navigate",
        navigation_path: "/area-hub-lab/actions",
      },
      icon_tap_action: {
        action: "navigate",
        navigation_path: "/area-hub-lab/actions",
      },
    });
    this.add("Readable alert", { alert_classes: ["door", "motion"] });
    this.iconCases = [
      {
        name: "Default motion icon",
        entityId: "binary_sensor.harness_motion",
        expectedIcon: "mdi:motion-sensor",
        registryOverride: false,
      },
      {
        name: "Registry icon override",
        entityId: "binary_sensor.harness_registry_motion",
        expectedIcon: "mdi:star",
        registryOverride: true,
      },
    ].map((fixture, _index, fixtures) => {
      const { card } = this.add(fixture.name, {
        sensor_classes: [],
        alert_classes: ["motion"],
        exclude_entities: fixtures
          .filter((item) => item !== fixture)
          .map((item) => item.entityId),
      });
      card.hass = iconHass(this._hass, fixture.entityId);
      return { ...fixture, card };
    });
    for (const position of ["bottom", "inline"])
      for (let n = 0; n <= 5; n++) {
        const { card } = this.add(`${position} ${n}`, {
          features_position: position,
          features: Array.from({ length: n }, (_, i) =>
            i === 0 ? { type: "area-controls" } : button(),
          ),
        });
        this.cases.push({ card, position, n });
      }
    for (const position of ["bottom", "inline"])
      for (const height of [24, 80]) {
        const { card } = this.add(`${position} auto ${height}px`, {
          features_position: position,
          grid_options: { rows: "auto" },
          features: [button(height)],
        });
        this.cases.push({ card, position, height });
      }
    this.styles = [];
    for (const [key, selector, property, valid, invalid] of properties) {
      const full = `--area-hub-card-${key}`;
      const value = { ...Object.fromEntries([[full, valid]]) };
      const a = this.add(`${key} valid`, { style_vars: value });
      const b = this.add(`${key} rejected`, {
        style_vars: { [full]: invalid },
      });
      this.styles.push({ key: full, selector, property, valid, invalid, a, b });
    }
    this.fallback = this.add(
      "Border fallback",
      {
        style_vars: {
          "--area-hub-card-border-color":
            "{{ 'red' if is_state('binary_sensor.harness_a_door', 'on') else None }}",
        },
      },
      { "--area-hub-card-border-color": "blue", "--divider-color": "gray" },
    );
    this.querySelector("#width").onchange = (event) => {
      for (const section of root.children)
        section.style.maxWidth = event.target.value;
    };
    this.querySelector("#checks").onclick = () => this.run();
  }
  async run() {
    if (this.running) return;
    this.running = true;
    const controls = [...this.querySelectorAll("#checks, #width")].map(
      (control) => [control, control.disabled],
    );
    const containers = [
      ...new Set([
        ...this.styles.flatMap(({ a, b }) => [a.container, b.container]),
        this.fallback.container,
      ]),
    ];
    const savedStyles = containers.map((container) => [
      container,
      container.getAttribute("style"),
    ]);
    const initialHass = this._hass;
    const savedHass = this.cards.map((card) => [card, card.hass]);
    controls.forEach(([control]) => {
      control.disabled = true;
    });
    try {
      await waitForRendered(...this.cards);
      this.querySelector("pre").textContent = "Running…";
      const results = [];
      const check = (ok, label, details = "") =>
        results.push(
          `${ok ? "PASS" : "FAIL"} ${label}${details ? " — " + details : ""}`,
        );
      const read = (card, selector, property) => {
        const el = card.shadowRoot.querySelector(selector);
        if (!el) return "MISSING";
        const css = getComputedStyle(el);
        return property.startsWith("--")
          ? css.getPropertyValue(property).trim()
          : css[property];
      };
      for (const { key, selector, property, valid, a, b } of this.styles) {
        await a.card.updateComplete;
        await b.card.updateComplete;
        await waitForRendered(a.card, b.card);
        check(
          read(a.card, selector, property) === valid,
          `${key} concrete`,
          read(a.card, selector, property),
        );
        check(
          !b.card.style.getPropertyValue(key),
          `${key} rejected override removed`,
        );
        const fallback = read(b.card, selector, property);
        a.container.style.setProperty(key, "initial");
        await waitForRendered(a.card, b.card);
        check(
          read(a.card, selector, property) === valid,
          `${key} instance takes precedence`,
        );
        a.container.style.removeProperty(key);
        b.container.style.setProperty(key, valid);
        await waitForRendered(a.card, b.card);
        check(
          read(b.card, selector, property) === valid,
          `${key} inherited theme fallback`,
          read(b.card, selector, property),
        );
        b.container.style.removeProperty(key);
        await waitForRendered(a.card, b.card);
        check(
          read(b.card, selector, property) === fallback,
          `${key} Home Assistant fallback restored`,
        );
      }
      for (const { card, position, n, height } of this.cases) {
        await card.updateComplete;
        await waitForRendered(card);
        const shadow = card.shadowRoot,
          main = shadow.querySelector(".main"),
          layout = shadow.querySelector(".layout"),
          slots = [...shadow.querySelectorAll(".slot")];
        const rect = card.getBoundingClientRect();
        check(
          card.scrollWidth <= card.clientWidth + 1,
          `${position} ${n ?? height} no card overflow`,
        );
        if (n !== undefined) {
          const rows =
            position === "bottom"
              ? 1 + n
              : 1 + Math.ceil(Math.max(0, n - 1) / 2);
          check(
            slots.length === n && card.getGridOptions().rows === rows,
            `${position} ${n} slots and grid`,
          );
          if (n === 0) {
            const surface = shadow.querySelector("ha-card");
            check(
              Math.abs(
                surface.getBoundingClientRect().height -
                  main.getBoundingClientRect().height,
              ) < 0.1,
              `${position} no features has no extra border height`,
            );
          }
          if (position === "inline" && n)
            check(
              Math.abs(
                main.getBoundingClientRect().width -
                  slots[0].getBoundingClientRect().width,
              ) < 1,
              `${position} ${n} equal first slots`,
            );
        }
        if (height) {
          const feature = slots[0].querySelector("hui-card-features");
          const descendants = [];
          const walk = (root) => {
            for (const el of root.querySelectorAll("*")) {
              if (el.tagName === "SERVICE-CALL") descendants.push(el);
              if (el.shadowRoot) walk(el.shadowRoot);
            }
          };
          if (feature.shadowRoot) walk(feature.shadowRoot);
          const rendered = descendants[0]?.getBoundingClientRect().height;
          check(
            Math.abs(rendered - height) < 1,
            `${position} requested ${height}px genuinely rendered`,
            String(rendered),
          );
          check(
            layout.getBoundingClientRect().bottom <= rect.bottom + 1,
            `${position} auto ${height}px contained`,
          );
        }
      }
      for (const { card, expectedIcon, registryOverride } of this.iconCases) {
        await card.updateComplete;
        const stateIcon = card.shadowRoot.querySelector(
          ".alert-badge ha-state-icon",
        );
        await stateIcon?.updateComplete;
        await waitForRendered(card);
        const resolved = stateIcon?.shadowRoot?.querySelector("ha-icon");
        check(
          resolved?.icon === expectedIcon,
          registryOverride
            ? "alert uses entity-registry icon override"
            : "alert resolves a device-class icon without an explicit state icon",
          resolved?.icon ?? "fallback icon",
        );
      }
      const { card, container } = this.fallback;
      const border = () => read(card, "ha-card", "borderTopColor");
      const initial = this._hass;
      // Only the local fixture's frontend snapshot changes; no HA service is called.
      for (const state of ["on", "off", "on"]) {
        card.hass = {
          ...initial,
          states: {
            ...initial.states,
            "binary_sensor.harness_a_door": {
              ...initial.states["binary_sensor.harness_a_door"],
              state,
            },
          },
        };
        await card.updateComplete;
        await waitForRendered(card);
        const expected = state === "on" ? "rgb(255, 0, 0)" : "rgb(0, 0, 255)";
        check(
          border() === expected,
          `border ${state} instance/theme transition`,
          border(),
        );
      }
      card.hass = {
        ...initial,
        states: {
          ...initial.states,
          "binary_sensor.harness_a_door": {
            ...initial.states["binary_sensor.harness_a_door"],
            state: "off",
          },
        },
      };
      container.style.removeProperty("--area-hub-card-border-color");
      await card.updateComplete;
      await waitForRendered(card);
      check(
        border() === "rgb(128, 128, 128)",
        "border Home Assistant fallback",
        border(),
      );
      container.style.setProperty("--area-hub-card-border-color", "blue");
      card.hass = initial;
      this.querySelector("pre").textContent =
        `${results.filter((x) => x.startsWith("PASS")).length}/${results.length} checks passed\n${results.join("\n")}`;
    } catch (error) {
      this.querySelector("pre").textContent =
        `Checks aborted: ${error instanceof Error ? error.message : String(error)}`;
    } finally {
      const restore = savedStyles.map(([container, style]) => () => {
        if (style === null) container.removeAttribute("style");
        else container.setAttribute("style", style);
      });
      restore.push(
        ...savedHass.map(([card, hass]) => () => {
          const iconCase = this.iconCases?.find((item) => item.card === card);
          card.hass =
            this._hass === initialHass
              ? hass
              : iconCase
                ? iconHass(this._hass, iconCase.entityId)
                : this._hass;
        }),
      );
      for (const cleanup of restore) {
        try {
          cleanup();
        } catch (error) {
          this.querySelector("pre").textContent +=
            `\nFixture restoration failed: ${String(error)}`;
        }
      }
      controls.forEach(([control, disabled]) => {
        control.disabled = disabled;
      });
      this.running = false;
    }
  }
}
customElements.define("area-hub-verification", Verification);
