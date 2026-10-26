// WCAG relative luminance and alpha compositing, shared with browser checks.
export function luminance([r, g, b]) {
  return [r, g, b]
    .map((v) => {
      v /= 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    })
    .reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
}
export function contrast(a, b) {
  const x = luminance(a),
    y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
export function composite(fg, bg) {
  const a = fg[3] ?? 1;
  return fg.slice(0, 3).map((v, i) => v * a + bg[i] * (1 - a));
}
// Browser-side audit of rendered HTML text and SVG labels. Gradients use their
// brightest endpoint, conservative for light text. SVG uses the map backing.
export function renderedContrast() {
  function rgb(s) {
    return s.match(/[\d.]+/g)?.map(Number) || [0, 0, 0, 0];
  }
  function lum(c) {
    return c
      .slice(0, 3)
      .map((v) => {
        v /= 255;
        return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      })
      .reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
  }
  function over(f, b) {
    const a = f[3] ?? 1;
    return f.slice(0, 3).map((v, i) => v * a + b[i] * (1 - a));
  }
  function background(el) {
    if (!el) return [11, 18, 17];
    const c = getComputedStyle(el),
      base = background(el.parentElement);
    let bg = over(rgb(c.backgroundColor), base);
    const stops = [...c.backgroundImage.matchAll(/rgba?\([^)]+\)/g)].map((x) =>
      over(rgb(x[0]), bg),
    );
    if (stops.length) bg = stops.sort((a, b) => lum(b) - lum(a))[0];
    if (el.classList.contains("map-frame")) bg = [25, 65, 65]; // includes the translucent flood corridor
    return bg;
  }
  const failures = [],
    checked = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walker.nextNode())) {
    const el = node.parentElement,
      text = node.textContent.trim();
    if (!el || !text || ["SCRIPT", "STYLE", "OPTION"].includes(el.tagName))
      continue;
    const c = getComputedStyle(el),
      b = el.getBoundingClientRect();
    if (
      !b.width ||
      !b.height ||
      c.visibility === "hidden" ||
      c.display === "none" ||
      Number(c.fontSize) === 0
    )
      continue;
    const svg = el instanceof SVGElement;
    if (svg && el.tagName !== "text" && el.tagName !== "tspan") continue;
    const bg = background(el),
      fg = over(rgb(svg ? c.fill : c.color), bg);
    const ratio =
      (Math.max(lum(fg), lum(bg)) + 0.05) / (Math.min(lum(fg), lum(bg)) + 0.05);
    const large =
      Number.parseFloat(c.fontSize) >= 24 ||
      (Number.parseFloat(c.fontSize) >= 18.66 && Number(c.fontWeight) >= 700);
    const row = {
      text: text.slice(0, 100),
      selector: el.className?.baseVal ?? el.className,
      ratio: Number(ratio.toFixed(2)),
      required: large ? 3 : 4.5,
    };
    checked.push(row);
    if (ratio + 0.005 < row.required) failures.push(row);
  }
  // Inputs' values/placeholders are not DOM text nodes.
  for (const el of document.querySelectorAll("input,textarea,select")) {
    if (!el.getBoundingClientRect().width) continue;
    for (const placeholder of [false, true]) {
      if (placeholder && !el.getAttribute("placeholder")) continue;
      const c = getComputedStyle(el, placeholder ? "::placeholder" : null),
        bg = background(el),
        fg = over(rgb(c.color), bg);
      const ratio =
        (Math.max(lum(fg), lum(bg)) + 0.05) /
        (Math.min(lum(fg), lum(bg)) + 0.05);
      const row = {
        text: placeholder
          ? el.getAttribute("placeholder")
          : el.getAttribute("aria-label") || el.id,
        ratio: Number(ratio.toFixed(2)),
        required: 4.5,
      };
      checked.push(row);
      if (ratio < 4.5) failures.push(row);
    }
  }
  return {
    checked: checked.length,
    minimum: Math.min(...checked.map((x) => x.ratio)),
    failures,
  };
}
