// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  installPresentation,
  pointTo,
} from "../../scripts/demo-presentation.mjs";
import { contrast, composite } from "../../scripts/contrast.mjs";
import { readFileSync } from "node:fs";

afterEach(() => {
  window.__demoPresentationCleanup?.();
  document.body.innerHTML = "";
  document.head.innerHTML = "";
  delete window.__demoPointer;
});
describe("Recording presentation", () => {
  it("adds a non-intercepting pointer and safe text captions only when invoked", () => {
    expect(document.querySelector("#demo-cursor")).toBeNull();
    installPresentation();
    const cursor = document.querySelector("#demo-cursor");
    expect(cursor.querySelector("svg path").getAttribute("fill")).toBe(
      "#fff4cb",
    );
    expect(document.head.textContent).toContain("pointer-events: none");
    document.dispatchEvent(
      new MouseEvent("mousemove", { clientX: 620, clientY: 340 }),
    );
    expect(cursor.style.transform).toBe("translate(620px, 340px)");
    expect(window.__demoPointer).toMatchObject({ x: 620, y: 340 });
  });
  it("records actual pointerdown coordinates and click feedback", () => {
    installPresentation();
    const animate = vi.fn();
    document.querySelector("#demo-click").animate = animate;
    const button = document.createElement("button");
    button.textContent = "Optimize restoration";
    document.body.append(button);
    button.dispatchEvent(
      new MouseEvent("pointerdown", {
        clientX: 500,
        clientY: 420,
        bubbles: true,
      }),
    );
    expect(window.__demoPointer.clicks).toEqual([
      { x: 500, y: 420, target: "Optimize restoration" },
    ]);
    expect(animate).toHaveBeenCalledOnce();
  });
  it("fails on missing or unmeasurable controls rather than clicking elsewhere", async () => {
    const page = { mouse: { move: vi.fn() } };
    await expect(
      pointTo(
        page,
        { waitFor: () => Promise.reject(new Error("missing control")) },
        false,
      ),
    ).rejects.toThrow("missing control");
    await expect(
      pointTo(
        page,
        {
          waitFor: async () => {},
          scrollIntoViewIfNeeded: async () => {},
          boundingBox: async () => null,
        },
        false,
      ),
    ).rejects.toThrow("No clickable bounds");
    expect(page.mouse.move).not.toHaveBeenCalled();
  });
});
describe("Dashboard palette", () => {
  const css = readFileSync("src/styles.css", "utf8");
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const tokens = Object.fromEntries(
    [...css.matchAll(/--([\w-]+):\s*(#[a-f\d]{6})/gi)].map(([, k, h]) => [
      k,
      hex(h),
    ]),
  );

  it("matches known WCAG contrast and alpha-composition reference values", () => {
    expect(contrast([255, 255, 255], [0, 0, 0])).toBe(21);
    expect(contrast([100, 100, 100], [100, 100, 100])).toBe(1);
    expect(composite([255, 255, 255, 0.5], [0, 0, 0])).toEqual([
      127.5, 127.5, 127.5,
    ]);
  });
  it.each(["background", "surface", "surface-raised"])(
    "text tokens meet contrast targets on %s",
    (background) => {
      for (const text of [
        "text-primary",
        "text-secondary",
        "accent",
        "warning",
        "medical",
        "shelter",
      ])
        expect(
          contrast(tokens[text], tokens[background]),
          `${text} on ${background}`,
        ).toBeGreaterThanOrEqual(4.5);
      // muted meta text and the disrupted state stay legible at small sizes
      for (const text of ["text-muted", "danger"])
        expect(
          contrast(tokens[text], tokens[background]),
          `${text} on ${background}`,
        ).toBeGreaterThanOrEqual(3);
      expect(contrast(tokens.focus, tokens[background])).toBeGreaterThanOrEqual(
        3,
      );
    },
  );
  it("primary buttons and essential map links meet their contrast targets", () => {
    expect(contrast(tokens["on-accent"], tokens.accent)).toBeGreaterThanOrEqual(
      4.5,
    );
    for (const background of ["background", "surface", "surface-raised"])
      expect(
        contrast(tokens.road, tokens[background]),
        `road on ${background}`,
      ).toBeGreaterThanOrEqual(3);
  });
});
