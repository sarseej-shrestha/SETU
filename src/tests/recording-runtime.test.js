// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const { server } = vi.hoisted(() => ({
  server: {
    listen: vi.fn(),
    close: vi.fn(),
    ssrLoadModule: vi.fn(),
  },
}));
vi.mock("vite", () => ({ createServer: vi.fn(async () => server) }));
vi.mock("node:fs", () => ({
  existsSync: vi.fn((file) => !String(file).includes("missing.js")),
  readFileSync: vi.fn(() => Buffer.from("<title>SETU</title>")),
}));
import { application, attachApplication } from "../../scripts/demo-runtime.mjs";
beforeEach(() => {
  vi.clearAllMocks();
  server.listen.mockResolvedValue(undefined);
  server.close.mockResolvedValue(undefined);
  server.ssrLoadModule.mockResolvedValue({});
  vi.stubGlobal("fetch", vi.fn());
  vi.stubEnv("SETU_BUNDLED", "0");
  vi.stubEnv("SETU_URL", "");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
describe("Recording application lifecycle", () => {
  it("reuses an available SETU server without binding a port", async () => {
    fetch.mockResolvedValue({
      ok: true,
      text: async () => "<title>SETU</title>",
    });
    const app = await application();
    expect(app.target).toBe("http://127.0.0.1:5173");
    expect(server.listen).not.toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledTimes(2);
  });
  it("starts once and checks availability when no server is running", async () => {
    fetch
      .mockRejectedValueOnce(new Error("connection refused"))
      .mockResolvedValueOnce({ ok: true });
    await application();
    expect(server.listen).toHaveBeenCalledOnce();
    expect(fetch).toHaveBeenCalledTimes(2);
  });
  it("reports a denied bind, closes resources, and never retries", async () => {
    fetch.mockRejectedValue(new Error("connection refused"));
    server.listen.mockRejectedValueOnce(new Error("listen EPERM"));
    await expect(application()).rejects.toThrow("EPERM");
    expect(server.listen).toHaveBeenCalledOnce();
    expect(server.close).toHaveBeenCalledOnce();
  });
  it("does not replace an unavailable explicit target or another application", async () => {
    vi.stubEnv("SETU_URL", "http://127.0.0.1:5174");
    fetch.mockRejectedValue(new Error("connection refused"));
    await expect(application()).rejects.toThrow("SETU_URL is unavailable");
    expect(server.listen).not.toHaveBeenCalled();
    fetch.mockResolvedValue({
      ok: true,
      text: async () => "Another application",
    });
    await expect(application()).rejects.toThrow("does not identify as SETU");
  });
  it("fulfills production build files in bundled mode without fetching or listening", async () => {
    vi.stubEnv("SETU_BUNDLED", "1");
    const app = await application();
    expect(fetch).not.toHaveBeenCalled();
    expect(server.listen).not.toHaveBeenCalled();
    const context = { route: vi.fn() };
    await attachApplication(context, app);
    const handler = context.route.mock.calls[0][1];
    const route = {
      request: () => ({ url: () => "http://setu.local/" }),
      fulfill: vi.fn(),
    };
    await handler(route);
    expect(route.fulfill.mock.calls[0][0]).toMatchObject({
      status: 200,
      contentType: "text/html",
    });
    expect(route.fulfill.mock.calls[0][0].body.toString()).toContain("SETU");
    await handler({
      ...route,
      request: () => ({ url: () => "http://setu.local/missing.js" }),
    });
    expect(route.fulfill.mock.lastCall[0].status).toBe(404);
  });
});
