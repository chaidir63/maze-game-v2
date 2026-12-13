import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync, statSync } from "node:fs";
import { join } from "node:path";

/* Screenshot driver over the Chrome DevTools Protocol. This build's
   --screenshot flag writes nothing, so the script drives Chrome itself.
   Each shot gets a fresh browser launched straight at its URL on its own
   debugging port and profile: a plain Page.navigate from about:blank is
   refused by this build's local-network access check, and a stale browser
   on a reused port would serve an old tab instead of the new one. The
   script also reports console errors and page exceptions. */
const CHROME = process.env.CHROME_PATH ?? "/opt/meta-chromium/chrome";
const BASE = process.argv[2] ?? "http://localhost:8080";
const OUT = process.argv[3] ?? "screenshots";
const SHOTS = [
  ["1-start.jpg", "?shot=start&seed=1"],
  ["2-play.jpg", "?shot=play&seed=1"],
  ["3-key.jpg", "?shot=key&seed=1"],
  ["4-end.jpg", "?shot=end&seed=1"],
];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitForHttp(url, tries) {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url);
      if (res.ok) return res;
    } catch {
      /* Chrome is still starting. */
    }
    await sleep(300);
  }
  throw new Error("DevTools endpoint never came up: " + url);
}

async function shootOne(url, outPath, tag) {
  const port = 9400 + Math.floor(Math.random() * 500);
  const profileDir = `/tmp/sunlit-cdp-${tag}`;
  mkdirSync(profileDir, { recursive: true });
  const policyPath = join(profileDir, "webgl-domains.txt");
  const policyBody = "hatch-webgl-all-origins-v1\n";
  writeFileSync(policyPath, policyBody);
  const policySha = createHash("sha256").update(policyBody).digest("hex");
  const chrome = spawn(
    CHROME,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-sandbox",
      "--disable-dev-shm-usage",
      "--disable-features=LocalNetworkAccessChecks",
      "--hide-scrollbars",
      "--no-first-run",
      `--user-data-dir=${profileDir}`,
      `--hatch-webgl-allowed-domains-file=${policyPath}`,
      `--hatch-webgl-allowed-domains-sha256=${policySha}`,
      `--remote-debugging-port=${port}`,
      "--window-size=1280,800",
      url,
    ],
    { stdio: "ignore" },
  );
  try {
    await waitForHttp(`http://127.0.0.1:${port}/json/version`, 40);
    const listRes = await fetch(`http://127.0.0.1:${port}/json/list`);
    const targets = await listRes.json();
    const page = targets.find((t) => t.type === "page");
    if (!page) throw new Error("no page target found");
    if (!page.url.startsWith("http://localhost:8080/") && !page.url.startsWith("http://127.0.0.1:8080/") && !page.url.startsWith("file://")) {
      throw new Error("unexpected tab url: " + page.url);
    }
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.onopen = resolve;
      ws.onerror = reject;
    });
    let nextId = 1;
    const pending = new Map();
    const consoleErrors = [];
    ws.onmessage = (event) => {
      const msg = JSON.parse(event.data);
      if (msg.id && pending.has(msg.id)) {
        const { resolve, reject } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      }
      if (msg.method === "Runtime.exceptionThrown") {
        consoleErrors.push("EXCEPTION: " + JSON.stringify(msg.params.exceptionDetails).slice(0, 500));
      }
      if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error") {
        consoleErrors.push("CONSOLE ERROR: " + JSON.stringify(msg.params.args).slice(0, 500));
      }
    };
    const send = (method, params) =>
      new Promise((resolve, reject) => {
        const id = nextId++;
        pending.set(id, { resolve, reject });
        ws.send(JSON.stringify({ id, method, params: params || {} }));
      });
    await send("Page.enable");
    await send("Runtime.enable");
    await send("Emulation.setDeviceMetricsOverride", {
      width: 1280,
      height: 800,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await sleep(3500);
    const shot = await send("Page.captureScreenshot", {
      format: "jpeg",
      quality: 88,
      clip: { x: 0, y: 0, width: 1280, height: 800, scale: 1 },
      captureBeyondViewport: true,
    });
    ws.close();
    writeFileSync(outPath, Buffer.from(shot.data, "base64"));
    return { size: statSync(outPath).size, consoleErrors };
  } finally {
    chrome.kill("SIGKILL");
    await sleep(700);
  }
}

async function main() {
  let failures = 0;
  for (const [name, query] of SHOTS) {
    const outPath = join(OUT, name);
    const url = BASE.endsWith(".html") ? BASE + query : BASE + "/" + query;
    const { size, consoleErrors } = await shootOne(url, outPath, name.replace(".jpg", ""));
    const ok = size > 10000;
    if (!ok) failures++;
    console.log(name, ok ? "OK " + size + " bytes" : "FAILED", consoleErrors.length ? "| " + consoleErrors.join(" | ") : "");
  }
  return failures;
}

main()
  .then((failures) => {
    process.exitCode = failures === 0 ? 0 : 1;
  })
  .catch((err) => {
    console.error("cdp-shoot failed:", err.message);
    process.exitCode = 2;
  });
