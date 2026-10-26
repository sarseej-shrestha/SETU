import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import {
  application,
  executablePath,
  viewport,
  root,
} from "./demo-runtime.mjs";

import { walkthrough } from "./demo-walkthrough.mjs";

const assets = path.join(root, "demo-assets");
const staging = path.join(
  assets,
  ".recording",
  new Date().toISOString().replaceAll(":", "-"),
);
const results = [],
  frames = [];
let app, browser;
function command(name, args) {
  const result = spawnSync(name, args, {
    encoding: "utf8",
    maxBuffer: 10 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${name} failed: ${result.stderr}`);
  return result.stdout;
}

try {
  command("ffmpeg", ["-version"]);
  command("ffprobe", ["-version"]);
  app = await application();
  browser = await chromium.launch({ headless: true, executablePath });
  const rehearsal = await browser.newContext({ viewport });
  try {
    await walkthrough(rehearsal, false, { app, staging, results, frames });
  } finally {
    await rehearsal.close();
  }
  if (process.argv.includes("--rehearse")) {
    console.log("PASS: complete guided rehearsal");
  } else {
    mkdirSync(staging, { recursive: true });
    const recording = await browser.newContext({
      viewport,
      recordVideo: { dir: staging, size: viewport },
    });
    let run;
    try {
      run = await walkthrough(recording, true, {
        app,
        staging,
        results,
        frames,
      });
    } finally {
      await recording.close();
    }
    const source = path.join(staging, "SETU-Nexus-Demo.webm");
    await run.page.video().saveAs(source);
    const pending = path.join(staging, "SETU-Nexus-Demo.mp4");
    command("ffmpeg", [
      "-y",
      "-i",
      source,
      "-r",
      "30",
      "-c:v",
      "libx264",
      "-preset",
      "medium",
      "-crf",
      "18",
      "-pix_fmt",
      "yuv420p",
      "-movflags",
      "+faststart",
      pending,
    ]);
    const metadata = JSON.parse(
      command("ffprobe", [
        "-v",
        "error",
        "-show_streams",
        "-show_format",
        "-of",
        "json",
        pending,
      ]),
    );
    const stream = metadata.streams.find((s) => s.codec_type === "video"),
      duration = Number(metadata.format.duration);
    assert.equal(stream.width, 1920);
    assert.equal(stream.height, 1080);
    assert.equal(stream.avg_frame_rate, "30/1");
    assert.ok(
      duration >= 140 && duration <= 150,
      `Unexpected duration ${duration}`,
    );
    command("ffmpeg", ["-v", "error", "-i", pending, "-f", "null", "-"]);
    // Extract actual encoded frames at screenshot checkpoints for visual review.
    const review = path.join(staging, "frames");
    mkdirSync(review, { recursive: true });
    for (const [i, frame] of frames.entries()) {
      const output = path.join(
        review,
        `frame-${String(i + 1).padStart(2, "0")}.png`,
      );
      command("ffmpeg", [
        "-y",
        "-ss",
        String(frame.videoTime),
        "-i",
        pending,
        "-frames:v",
        "1",
        output,
      ]);
      // Verify pale cursor pixels survive H.264 encoding in its measured region.
      const crop = spawnSync("ffmpeg", [
        "-v",
        "error",
        "-ss",
        String(frame.videoTime),
        "-i",
        pending,
        "-frames:v",
        "1",
        "-vf",
        `crop=30:38:${Math.floor(frame.cursor.x)}:${Math.floor(frame.cursor.y)}`,
        "-f",
        "rawvideo",
        "-pix_fmt",
        "rgb24",
        "pipe:1",
      ]);
      if (crop.error) throw crop.error;
      assert.equal(crop.status, 0, "Cursor frame must decode");
      let palePixels = 0;
      for (let k = 0; k < crop.stdout.length; k += 3)
        if (
          crop.stdout[k] >= 235 &&
          crop.stdout[k + 1] >= 225 &&
          crop.stdout[k + 2] >= 150 &&
          crop.stdout[k] - crop.stdout[k + 2] > 20
        )
          palePixels++;
      assert.ok(
        palePixels >= 100,
        `Cursor missing from encoded frame ${i + 1}: ${palePixels} pale pixels`,
      );
      frame.cursor.encodedPalePixels = palePixels;
      frame.reviewFrame = path.relative(assets, output);
    }
    const report = {
      output: path.join(assets, "SETU-Nexus-Demo.mp4"),
      mode: app.bundled
        ? "unmodified production build via Playwright route"
        : "HTTP server",
      duration,
      width: stream.width,
      height: stream.height,
      fps: 30,
      codec: stream.codec_name,
      frameDecode: "passed",
      audio: "silent; on-screen chapter captions",
      results,
      frames,
      clicks: run.clicks,
      expected: run.expected,
    };
    writeFileSync(
      path.join(staging, "SETU-Nexus-Demo-verification.json"),
      JSON.stringify(report, null, 2) + "\n",
    );
    for (const name of [
      "SETU-Nexus-Demo.mp4",
      "SETU-Nexus-Demo.webm",
      "SETU-Nexus-Demo-verification.json",
      "01-dashboard.png",
      "02-anticipate.png",
      "03-respond.png",
      "04-recover.png",
      "05-results.png",
    ])
      renameSync(path.join(staging, name), path.join(assets, name));
    console.log(
      `PASS: ${report.output}; ${duration}s; 1920×1080; 30 FPS; full decode passed. Review frames: ${review}`,
    );
  }
} catch (error) {
  console.error(`RECORDING NOT COMPLETED: ${error.stack}`);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  if (app) await app.server.close();
}
