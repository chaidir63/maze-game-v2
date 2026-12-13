import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync, existsSync, statSync } from "node:fs";
import { join } from "node:path";

/* Take the four staged screenshots with headless Chromium. This build of
   Chrome refuses to start without a WebGL domain policy file, so the
   script writes one (allow all origins) and hands Chrome its path and
   sha256 on the command line. */
const CHROME = process.env.CHROME_PATH ?? "/opt/meta-chromium/chrome";
const BASE = process.argv[2] ?? "http://localhost:8080";
const OUT = process.argv[3] ?? "screenshots";
const SHOTS = [
  ["1-start.jpg", "?shot=start&seed=1"],
  ["2-play.jpg", "?shot=play&seed=1"],
  ["3-key.jpg", "?shot=key&seed=1"],
  ["4-end.jpg", "?shot=end&seed=1"],
];

const profileDir = "/tmp/sunlit-chrome-profile";
mkdirSync(profileDir, { recursive: true });
const policyPath = join(profileDir, "webgl-domains.txt");
const policyBody = "hatch-webgl-all-origins-v1\n";
writeFileSync(policyPath, policyBody);
const policySha = createHash("sha256").update(policyBody).digest("hex");

let failures = 0;
for (const [name, query] of SHOTS) {
  const outPath = join(OUT, name);
  const args = [
    "--headless",
    "--disable-gpu",
    "--no-sandbox",
    "--hide-scrollbars",
    "--no-first-run",
    `--user-data-dir=${profileDir}`,
    `--hatch-webgl-allowed-domains-file=${policyPath}`,
    `--hatch-webgl-allowed-domains-sha256=${policySha}`,
    "--window-size=1280,800",
    "--virtual-time-budget=5000",
    `--screenshot=${outPath}`,
    BASE + "/" + query,
  ];
  const res = spawnSync(CHROME, args, { stdio: "pipe" });
  const size = existsSync(outPath) ? statSync(outPath).size : 0;
  const ok = size > 10000;
  if (!ok) failures++;
  console.log(name, ok ? "OK " + size + " bytes" : "FAILED", "chrome exit", res.status);
}
process.exit(failures === 0 ? 0 : 1);
