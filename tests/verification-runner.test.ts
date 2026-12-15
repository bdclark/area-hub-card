// @vitest-environment jsdom
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

type Hass = { states: Record<string, { state: string }> };
interface FixtureCard extends HTMLElement {
  hass: Hass;
  updateComplete: Promise<unknown>;
}
interface Fixture {
  card: FixtureCard;
  container: HTMLElement;
}
interface Panel extends HTMLElement {
  ready: boolean;
  running: boolean;
  hass: Hass;
  cards: FixtureCard[];
  styles: {
    key: string;
    selector: string;
    property: string;
    valid: string;
    a: Fixture;
    b: Fixture;
  }[];
  cases: [];
  iconCases: [];
  fallback: Fixture;
  run(): Promise<void>;
}
let waitForRendered: (...cards: HTMLElement[]) => Promise<void>;
beforeAll(async () => {
  const path = "../dev/ha/www/area-hub-verification.mjs";
  const module = (await import(path)) as {
    waitForRendered: typeof waitForRendered;
  };
  waitForRendered = module.waitForRendered;
});
beforeEach(() => {
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) =>
    setTimeout(() => callback(performance.now()), 1),
  );
});
afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
function fixture(panel: Panel): Fixture {
  const container = document.createElement("section");
  container.setAttribute("style", "--keep: green !important");
  const card = Object.assign(document.createElement("div"), {
    hass: { states: {} } as Hass,
    updateComplete: Promise.resolve(),
  });
  card.attachShadow({ mode: "open" }).innerHTML =
    '<ha-card style="border-color:blue"><span class="primary" style="min-width:10px"></span></ha-card>';
  container.append(card);
  panel.append(container);
  return { card, container };
}
function panel() {
  const panel = document.createElement("area-hub-verification") as Panel;
  panel.ready = true;
  panel.innerHTML =
    '<button id="checks">Run checks</button><select id="width" disabled></select><pre></pre>';
  document.body.append(panel);
  const a = fixture(panel),
    b = fixture(panel),
    fallback = fixture(panel);
  fallback.container.style.setProperty("--area-hub-card-border-color", "blue");
  panel.styles = [
    {
      key: "--size",
      selector: ".primary",
      property: "minWidth",
      valid: "10px",
      a,
      b,
    },
  ];
  panel.cases = [];
  panel.iconCases = [];
  panel.fallback = fallback;
  panel.cards = [a.card, b.card, fallback.card];
  panel.hass = { states: { "binary_sensor.harness_a_door": { state: "on" } } };
  return { panel, a, b, fallback };
}

describe("verification runner restoration", () => {
  it("restores exact inherited styles after an exception midway through the checks and allows another run", async () => {
    const { panel: p, a, b, fallback } = panel();
    const fixtures = [a, b, fallback];
    const before = fixtures.map((f) => f.container.getAttribute("style"));
    const original = b.container.style.setProperty.bind(b.container.style);
    const mutate = vi
      .spyOn(b.container.style, "setProperty")
      .mockImplementation((key, value) => {
        original(key, value);
        throw new Error("injected check failure");
      });
    await p.run();
    expect(fixtures.map((f) => f.container.getAttribute("style"))).toEqual(
      before,
    );
    expect(p.querySelector("pre")!.textContent).toContain(
      "injected check failure",
    );
    expect(p.querySelector<HTMLButtonElement>("#checks")!.disabled).toBe(false);
    expect(p.querySelector<HTMLSelectElement>("#width")!.disabled).toBe(true);
    expect(p.running).toBe(false);
    mutate.mockRestore();
    await p.run();
    expect(p.querySelector("pre")!.textContent).toContain("checks passed");
  });

  it.each([false, true])(
    "restores fixture state after failure, including a newer HA snapshot: %s",
    async (newer) => {
      const { panel: p, fallback } = panel();
      p.styles = [];
      const initial = fallback.card.hass;
      const latest = {
        states: { "binary_sensor.harness_a_door": { state: "unknown" } },
      };
      let current = initial;
      Object.defineProperty(fallback.card, "hass", {
        get: () => current,
        set: (value: Hass) => {
          current = value;
          if (value.states["binary_sensor.harness_a_door"]?.state === "off") {
            if (newer) p.hass = latest;
            throw new Error("state check interrupted");
          }
        },
      });
      await p.run();
      for (const card of p.cards)
        expect(card.hass).toBe(newer ? latest : initial);
      expect(p.querySelector("pre")!.textContent).toContain(
        "state check interrupted",
      );
      expect(p.querySelector<HTMLButtonElement>("#checks")!.disabled).toBe(
        false,
      );
    },
  );

  it("continues cleanup and reenables controls when one restoration throws", async () => {
    const { panel: p, a, b } = panel();
    const original = a.container.style.setProperty.bind(a.container.style);
    vi.spyOn(a.container.style, "setProperty").mockImplementation(
      (key, value) => {
        original(key, value);
        throw new Error("stop checks");
      },
    );
    vi.spyOn(a.container, "setAttribute").mockImplementation(() => {
      throw new Error("restore failed");
    });
    const before = b.container.getAttribute("style");
    await p.run();
    expect(b.container.getAttribute("style")).toBe(before);
    expect(p.querySelector("pre")!.textContent).toContain(
      "Fixture restoration failed",
    );
    expect(p.querySelector<HTMLButtonElement>("#checks")!.disabled).toBe(false);
    expect(p.running).toBe(false);
  });

  it("contains a rendering rejection before checks start", async () => {
    const { panel: p, a } = panel();
    a.card.updateComplete = Promise.reject(new Error("native render rejected"));
    await p.run();
    expect(p.querySelector("pre")!.textContent).toContain(
      "native render rejected",
    );
    expect(p.querySelector<HTMLButtonElement>("#checks")!.disabled).toBe(false);
  });
});

describe("fixture rendering readiness", () => {
  it("waits for finite CSS transitions and ignores looping animations", async () => {
    const { a } = panel();
    let finish!: () => void;
    const transition = {
      playState: "running",
      effect: { getComputedTiming: () => ({ endTime: 300 }) },
      finished: new Promise<void>((resolve) => {
        finish = resolve;
      }),
    };
    const looping = {
      playState: "running",
      effect: { getComputedTiming: () => ({ endTime: Infinity }) },
      finished: new Promise(() => {}),
    };
    Object.assign(a.card, { getAnimations: () => [transition, looping] });
    let ready = false;
    const wait = waitForRendered(a.card).then(() => {
      ready = true;
    });
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(ready).toBe(false);
    transition.playState = "finished";
    finish();
    await wait;
    expect(ready).toBe(true);
  });
  it("waits for nested updates and notices replacement descendants", async () => {
    const { a } = panel();
    const child = a.card.shadowRoot!.querySelector(".primary")!;
    let finish!: () => void;
    Object.assign(child, {
      updateComplete: new Promise<void>((resolve) => {
        finish = resolve;
      }),
    });
    let ready = false;
    const wait = waitForRendered(a.card).then(() => {
      ready = true;
    });
    await Promise.resolve();
    expect(ready).toBe(false);
    child.append(document.createElement("span"));
    finish();
    await wait;
    expect(ready).toBe(true);
  });

  it("times out a native update that never completes", async () => {
    vi.useFakeTimers();
    const { a } = panel();
    a.card.updateComplete = new Promise(() => {});
    const result = expect(waitForRendered(a.card)).rejects.toThrow("Timed out");
    await vi.advanceTimersByTimeAsync(5000);
    await result;
  });
});
