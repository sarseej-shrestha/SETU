// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import App from "../App";
import { scenarios } from "../data/scenarios";
import { analyze } from "../lib/graph";
import { optimize } from "../lib/optimization";
import { stepState } from "../features/respond/simulation";

let container: HTMLDivElement, root: Root;
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver = ResizeObserverMock;
function button(label: string) {
  const found = [...container.querySelectorAll("button")].find(
    (b) =>
      b.textContent?.trim() === label || b.getAttribute("aria-label") === label,
  );
  if (!found) throw new Error(`Missing button: ${label}`);
  return found;
}
async function click(label: string) {
  await act(async () => button(label).click());
}
function metric(label: string) {
  return container.querySelector(`[data-metric="${label}"]`)?.textContent;
}
async function change(
  el: HTMLSelectElement | HTMLInputElement | HTMLTextAreaElement,
  value: string,
) {
  await act(async () => {
    const proto =
      el instanceof HTMLSelectElement
        ? HTMLSelectElement.prototype
        : el instanceof HTMLTextAreaElement
          ? HTMLTextAreaElement.prototype
          : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, value);
    el.dispatchEvent(
      new Event(el instanceof HTMLSelectElement ? "change" : "input", {
        bubbles: true,
      }),
    );
    el.dispatchEvent(new Event("change", { bubbles: true }));
  });
}
beforeEach(async () => {
  localStorage.clear();
  history.replaceState(null, "", "/");
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
    x: 0,
    y: 0,
    top: 0,
    left: 0,
    right: 800,
    bottom: 200,
    width: 800,
    height: 200,
    toJSON: () => ({}),
  });
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => root.render(<App />));
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});
describe("Rendered application consistency", () => {
  it("runs all eight guided steps and displays the engine metrics", async () => {
    const s = scenarios[0],
      damaged = stepState(s, 2).statuses,
      p = optimize(s, damaged, 300),
      base = analyze(s, damaged);
    expect(metric("Essential-service access")).toBe("100%");
    await click("Run Disaster Simulation");
    await click("Next step");
    expect(Number(metric("Flood-exposed connections"))).toBeGreaterThan(0);
    await click("Next step");
    expect(metric("Infrastructure disruptions")).toBe("6");
    expect(metric("Communities connected")).toBe(`${base.served} / 10`);
    expect(metric("Essential-service access")).toBe(`${base.coverage}%`);
    await click("Next step");
    expect(container.querySelectorAll("tbody tr")).toHaveLength(10);
    await click("Next step");
    expect((container.querySelector("#budget") as HTMLInputElement).value).toBe(
      "300",
    );
    await click("Next step");
    expect(container.textContent).toContain(
      `Restore ${p.best.reconnected} communities`,
    );
    expect(container.textContent).toContain(
      `${p.evaluated} affordable subsets evaluated`,
    );
    await click("Apply recommended plan");
    expect(metric("Essential-service access")).toBe(
      `${p.best.metrics.coverage}%`,
    );
    expect(metric("Infrastructure disruptions")).toBe(
      String(6 - p.best.ids.length),
    );
    await click("Next step");
    expect(container.textContent).toContain("Results");
    await click("Finish & reset");
    expect(metric("Infrastructure disruptions")).toBe("0");
    expect(metric("Flood-exposed connections")).toBe("0");
    expect(metric("Essential-service access")).toBe("100%");
  });
  it("applies the real recommended plan and consumes the budget", async () => {
    await click("Run Disaster Simulation");
    await click("Step 6: Restoration optimization");
    await click("Apply recommended plan");
    expect(metric("Essential-service access")).toBe("100%");
    expect((container.querySelector("#budget") as HTMLInputElement).value).toBe(
      "300",
    );
    expect(container.textContent).toContain("$60k unspent");
    expect(container.textContent).not.toContain("Restore 0 communities");
  });
  it("changes status, excludes uncertainty, and calculates a route", async () => {
    await click("Run Disaster Simulation");
    await click("Step 4: Connectivity analysis");
    await click("operational");
    expect(metric("Infrastructure disruptions")).toBe("5");
    const connected = metric("Essential-service access");
    await click("uncertain");
    expect(metric("Infrastructure disruptions")).toBe("5");
    expect(metric("Essential-service access")).not.toBe(connected);
    await click("Calculate route");
    expect(container.textContent).toContain("No confirmed route");
  });
  it("records exercise evidence and clears it on reset", async () => {
    await click("Respond");
    await change(
      container.querySelector("#incident")!,
      "Exercise bridge report",
    );
    await change(container.querySelector("#evidence")!, "Tabletop observer");
    await click("Record incident");
    expect(container.textContent).toContain("Exercise bridge report");
    expect(container.textContent).toContain("Tabletop observer");
    await click("Reset scenario");
    await click("Respond");
    expect(container.textContent).not.toContain("Exercise bridge report");
  });
  it("switches to Nepal and reuses the full recovery engine", async () => {
    await change(container.querySelector('[aria-label="Scenario"]')!, "nepal");
    expect(container.textContent).toContain("Illustrative monsoon scenario");
    await click("Run Disaster Simulation");
    await click("Step 6: Restoration optimization");
    await click("Apply recommended plan");
    expect(metric("Communities connected")).toBe("10 / 10");
  });
  it("previous guided step reconstructs disruption after recovery", async () => {
    await click("Run Disaster Simulation");
    expect((button("Step 7: Recovery") as HTMLButtonElement).disabled).toBe(
      true,
    );
    await click("Step 6: Restoration optimization");
    await click("Apply recommended plan");
    expect(metric("Essential-service access")).toBe("100%");
    await click("Previous");
    expect(metric("Infrastructure disruptions")).toBe("6");
    expect(metric("Essential-service access")).toBe(
      `${analyze(scenarios[0], stepState(scenarios[0], 2).statuses).coverage}%`,
    );
  });
  it("manually closes a bridge and recalculates its hospital route", async () => {
    await click("Run Disaster Simulation");
    await click("Step 4: Connectivity analysis");
    await click("operational");
    const reopened = analyze(scenarios[0], {
      ...stepState(scenarios[0], 2).statuses,
      r12: "operational",
    });
    expect(metric("Essential-service access")).toBe(`${reopened.coverage}%`);
    await click("Calculate route");
    expect(container.querySelector(".route-result")?.textContent).toContain(
      "simulated min",
    );
    await click("closed");
    expect(container.querySelector(".route-result")?.textContent).toContain(
      "No confirmed route",
    );
    expect(metric("Essential-service access")).toBe(
      `${analyze(scenarios[0], stepState(scenarios[0], 2).statuses).coverage}%`,
    );
    expect(button("closed").getAttribute("aria-pressed")).toBe("true");
  });
  it("compares two genuine budget plans before applying a repair combination", async () => {
    await click("Run Disaster Simulation");
    await click("Step 5: Resource constraints");
    const damaged = stepState(scenarios[0], 2).statuses;
    for (const budget of [150, 300]) {
      await click(`$${budget}k`);
      expect(container.querySelector(".optimization-result")).toBeNull();
      await click("Optimize restoration");
      const plan = optimize(scenarios[0], damaged, budget);
      expect(
        container.querySelector(".optimization-result h3")?.textContent,
      ).toBe(`Restore ${plan.best.reconnected} communities`);
      expect(
        [...container.querySelectorAll(".repair-row strong")].map(
          (el) => el.textContent,
        ),
      ).toEqual(
        plan.best.ids.map(
          (id) => scenarios[0].roads.find((r) => r.id === id)!.name,
        ),
      );
      expect(container.querySelector(".comparison")?.textContent).toContain(
        `+${plan.baseline.reconnected} communities`,
      );
    }
    await click("Apply recommended plan");
    expect(metric("Essential-service access")).toBe("100%");
    expect((container.querySelector("#budget") as HTMLInputElement).value).toBe(
      "60",
    );
  });
});
