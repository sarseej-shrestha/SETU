export function installPresentation() {
  window.__demoPresentationCleanup?.();
  const controller = new AbortController();
  const style = document.createElement("style");
  style.textContent = `
    html { scroll-padding-top: 94px; }
    body { padding-top: 78px; cursor: none !important; }
    body * { cursor: none !important; scroll-margin-top: 94px; }
    .sidebar { top: 78px; }
    #demo-caption { position: fixed; inset: 0 0 auto; height: 78px; z-index: 2147483645; background: #0b1211; border-bottom: 1px solid #779584; padding: 12px 38px; display: flex; flex-direction: column; justify-content: center; gap: 5px; pointer-events: none; }
    #demo-caption strong { color: #91dfb9; font: 600 19px system-ui; letter-spacing: 1px; }
    #demo-caption span { color: #e4eee8; font: 15px system-ui; }
    #demo-cursor { position: fixed; top: 0; left: 0; width: 30px; height: 38px; z-index: 2147483647; pointer-events: none; filter: drop-shadow(0 2px 3px #000); }
    #demo-click { position: fixed; width: 38px; height: 38px; border: 3px solid #ffe3a0; border-radius: 50%; z-index: 2147483646; pointer-events: none; opacity: 0; }
  `;
  document.head.append(style);
  const caption = document.createElement("div");
  caption.id = "demo-caption";
  caption.innerHTML =
    "<strong>SETU — Predict. Protect. Recover.</strong><span>2026 Nexus Louisiana Technology Cup · Synthetic Louisiana planning scenario</span>";
  const cursor = document.createElement("div");
  cursor.id = "demo-cursor";
  cursor.innerHTML =
    '<svg width="30" height="38" viewBox="0 0 30 38"><path d="M3 2L4 29L11 23L17 35L23 32L17 21L27 20Z" fill="#fff4cb" stroke="#08130e" stroke-width="2.5"/></svg>';
  const click = document.createElement("div");
  click.id = "demo-click";
  document.body.append(caption, cursor, click);
  window.__demoPointer = { x: 250, y: 95, clicks: [] };
  function move(x, y) {
    Object.assign(window.__demoPointer, { x, y });
    cursor.style.transform = `translate(${x}px, ${y}px)`;
  }
  move(250, 95);
  document.addEventListener("mousemove", (e) => move(e.clientX, e.clientY), {
    signal: controller.signal,
  });
  document.addEventListener(
    "pointerdown",
    (e) => {
      move(e.clientX, e.clientY);
      window.__demoPointer.clicks.push({
        x: e.clientX,
        y: e.clientY,
        target:
          e.target
            .closest("button, input, select, textarea, [role=button]")
            ?.getAttribute("aria-label") ||
          e.target.textContent?.trim().slice(0, 70),
      });
      Object.assign(click.style, {
        left: `${e.clientX - 19}px`,
        top: `${e.clientY - 19}px`,
      });
      click.animate(
        [
          { opacity: 0.8, transform: "scale(.55)" },
          { opacity: 0, transform: "scale(1)" },
        ],
        { duration: 420 },
      );
    },
    { signal: controller.signal },
  );
  window.__demoPresentationCleanup = () => {
    controller.abort();
    for (const el of [style, caption, cursor, click]) el.remove();
    delete window.__demoPointer;
    delete window.__demoPresentationCleanup;
  };
}

export async function pointTo(page, locator, slow = true) {
  await locator.waitFor({ state: "visible" });
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  if (!box || box.width <= 0 || box.height <= 0)
    throw new Error(`No clickable bounds for ${locator}`);
  const target = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const start = await page.evaluate(
    () => window.__demoPointer || { x: 250, y: 95 },
  );
  const frames = slow ? 32 : 1;
  for (let i = 1; i <= frames; i++) {
    const t = i / frames,
      ease = t * t * (3 - 2 * t);
    await page.mouse.move(
      start.x + (target.x - start.x) * ease,
      start.y + (target.y - start.y) * ease,
    );
    if (slow) await page.waitForTimeout(16);
  }
  if (slow) await page.waitForTimeout(320);
  return target;
}
