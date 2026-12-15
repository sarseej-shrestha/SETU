import { createServer } from "vite";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const root = fileURLToPath(new URL("../", import.meta.url));
export const viewport = { width: 1920, height: 1080 };
export const executablePath =
  process.env.CHROMIUM_PATH ||
  [
    "/Users/userselu/Library/Caches/ms-playwright/chromium-1234/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing",
  ].find(existsSync);

export async function application() {
  const bundled = process.env.SETU_BUNDLED === "1";
  const server = await createServer({
    root,
    server: { host: "127.0.0.1", port: 5173, strictPort: true },
  });
  try {
    let target = process.env.SETU_URL || "http://127.0.0.1:5173";
    if (bundled) {
      if (!existsSync(path.join(root, "dist/index.html")))
        throw new Error("Run npm run build before SETU_BUNDLED=1.");
      target = "http://setu.local";
    } else {
      let available = false;
      try {
        const response = await fetch(target, {
          signal: AbortSignal.timeout(1500),
        });
        const html = await response.text();
        if (response.ok && html.includes("SETU")) available = true;
        else
          throw new Error(`The server at ${target} does not identify as SETU.`);
      } catch (error) {
        if (error.message.includes("does not identify")) throw error;
      }
      if (!available) {
        if (process.env.SETU_URL)
          throw new Error(`SETU_URL is unavailable: ${target}`);
        // One attempt only. Do not retry sandbox-denied binds.
        await server.listen();
      }
      const response = await fetch(target, {
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok)
        throw new Error(`Application unavailable: HTTP ${response.status}`);
    }
    const { scenarios } = await server.ssrLoadModule("/src/data/scenarios.ts");
    const { analyze, shortestPath } = await server.ssrLoadModule(
      "/src/lib/graph/index.ts",
    );
    const { optimize } = await server.ssrLoadModule(
      "/src/lib/optimization/index.ts",
    );
    const { exposure } = await server.ssrLoadModule(
      "/src/features/anticipate/spatial.ts",
    );
    return {
      server,
      target,
      bundled,
      scenarios,
      analyze,
      shortestPath,
      optimize,
      exposure,
    };
  } catch (error) {
    await server.close();
    throw error;
  }
}

export async function attachApplication(context, app) {
  if (!app.bundled) return;
  // Deliver the unmodified production build to Chromium without a TCP listener.
  await context.route("http://setu.local/**", async (route) => {
    const pathname = decodeURIComponent(
      new URL(route.request().url()).pathname,
    );
    const file = path.resolve(
      root,
      "dist",
      pathname === "/" || pathname === "/demo" ? "index.html" : `.${pathname}`,
    );
    if (
      !file.startsWith(path.join(root, "dist") + path.sep) ||
      !existsSync(file)
    ) {
      await route.fulfill({ status: 404, body: "Not found" });
      return;
    }
    const contentType =
      {
        ".html": "text/html",
        ".js": "application/javascript",
        ".css": "text/css",
        ".svg": "image/svg+xml",
        ".png": "image/png",
      }[path.extname(file)] || "application/octet-stream";
    await route.fulfill({ status: 200, contentType, body: readFileSync(file) });
  });
}
