import { spawn, spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

const HAS_SAFE_SQLITE = spawnSync("sqlite3", ["-safe", "-readonly", "-json", ":memory:", "SELECT 1"]).status === 0;
const SQLITE_SHIM = `import { DatabaseSync } from "node:sqlite";
const [safe, ro, fmt, cmd, timeout, file, sql, ...rest] = process.argv.slice(2);
if (safe !== "-safe" || ro !== "-readonly" || fmt !== "-json" || cmd !== "-cmd" || timeout !== ".timeout 100" || !file || !sql || rest.length) process.exit(2);
const db = new DatabaseSync(file, { readOnly: true, timeout: 100 });
try { const rows = db.prepare(sql).all(); if (rows.length) console.log(JSON.stringify(rows)); } finally { db.close(); }
`;

export const loadManifest = () => JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "manifest.json"), "utf8"));

export function auditManifestLimits(m) {
  const errs = [];
  for (const [k, list] of [["cmd", m.host?.commands ?? []], ["proc", m.host?.processes ?? []]]) {
    for (const e of list) {
      const a = e.args ?? [];
      if (a.length > 16) errs.push(`${k}:${e.id} args=${a.length}`);
      a.forEach((v, i) => {
        if (Buffer.byteLength(String(v), "utf8") > 1024) errs.push(`${k}:${e.id}[${i}]>1024`);
        if (String(v).includes("\0")) errs.push(`${k}:${e.id}[${i}] NUL`);
      });
      if (k === "cmd" && ((e.maxInputBytes ?? 0) > 65_536 || (e.maxOutputBytes ?? 0) > 1_048_576)) errs.push(`${k}:${e.id} io`);
    }
  }
  return errs;
}

// A script that exits before reading stdin makes spawnSync report EPIPE alongside a valid exit status.
const exitedBeforeReadingInput = (r) => r.error.code === "EPIPE" && r.status !== null;
const throwSpawnError = (r) => {
  if (r.error && !exitedBeforeReadingInput(r)) throw r.error;
};

export function createShellSandbox(prefix = "agy-sh-") {
  const root = mkdtempSync(join(tmpdir(), prefix));
  const home = join(root, "home"), stateHome = join(home, ".local/state"), binDir = join(root, "bin"), tmpDir = join(root, "tmp");
  for (const d of [stateHome, join(home, ".local/bin"), binDir, tmpDir]) mkdirSync(d, { recursive: true });
  const writeBin = (name, script) => {
    const f = join(binDir, name);
    writeFileSync(f, `#!/bin/sh\n${script}\n`, "utf8");
    chmodSync(f, 0o755);
    return f;
  };
  const shim = join(binDir, "sqlite.mjs");
  if (!HAS_SAFE_SQLITE) {
    writeFileSync(shim, SQLITE_SHIM, "utf8");
    writeBin("sqlite3", 'exec "$AGY_TEST_NODE" "$AGY_TEST_SQLITE" "$@"');
  }
  const env = (extra = {}) => ({
    ...process.env, HOME: home, XDG_STATE_HOME: stateHome, TMPDIR: tmpDir,
    PATH: `${binDir}:${join(home, ".local/bin")}:${process.env.PATH ?? "/usr/bin:/bin"}`,
    ...(HAS_SAFE_SQLITE ? {} : { AGY_TEST_NODE: process.execPath, AGY_TEST_SQLITE: shim }),
    ...extra,
  });

  const runCmd = (m, id, { input = "", env: e = {}, cwd = root, timeout = 5_000 } = {}) => {
    const c = (m.host?.commands ?? []).find((x) => x.id === id);
    if (!c) throw new Error(`missing cmd ${id}`);
    if (Buffer.byteLength(input, "utf8") > (c.maxInputBytes ?? 65_536)) throw new Error(`${id} exceeds maxInputBytes`);
    const r = spawnSync(c.program, c.args ?? [], { input, cwd, env: env(e), encoding: "utf8", timeout, maxBuffer: (c.maxOutputBytes ?? 1_048_576) + 65_536 });
    throwSpawnError(r);
    if (Buffer.byteLength(r.stdout ?? "", "utf8") > (c.maxOutputBytes ?? 1_048_576)) throw new Error(`${id} exceeds maxOutputBytes`);
    return { status: r.status, stdout: r.stdout ?? "", stderr: r.stderr ?? "" };
  };
  const runProc = (m, id, args = [], { env: e = {}, cwd = root, timeout = 15_000 } = {}) => {
    const p = (m.host?.processes ?? []).find((x) => x.id === id);
    if (!p) throw new Error(`missing proc ${id}`);
    const r = spawnSync(p.program, [...(p.args ?? []), ...args], { cwd, env: env(e), encoding: "utf8", timeout, maxBuffer: 2 * 1024 * 1024 });
    if (r.error) throw r.error;
    return { status: r.status, stdout: r.stdout ?? "", stderr: r.stderr ?? "" };
  };
  const execTool = (bin, args) => {
    const r = spawnSync(bin, args, { encoding: "utf8", timeout: 5_000 });
    if (r.error || r.status !== 0) throw r.error ?? new Error(`${bin} ${r.status}: ${r.stderr}`);
  };
  const runFile = (file, args = [], { input = "", env: e = {}, cwd = root, timeout = 5_000 } = {}) => new Promise((resolve, reject) => {
    const child = spawn(file, args, { cwd, env: env(e), stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "", stderr = "";
    const timer = setTimeout(() => { child.kill("SIGKILL"); reject(new Error(`${file} timed out`)); }, timeout);
    child.stdout.setEncoding("utf8"); child.stderr.setEncoding("utf8");
    child.stdout.on("data", (d) => { stdout += d; });
    child.stderr.on("data", (d) => { stderr += d; });
    child.on("error", (err) => { clearTimeout(timer); reject(err); });
    child.on("close", (status) => { clearTimeout(timer); resolve({ status, stdout, stderr }); });
    child.stdin.on("error", (err) => { if (err.code !== "EPIPE") { clearTimeout(timer); reject(err); } });
    child.stdin.end(input);
  });
  return {
    root, home, stateHome, profileDir: join(stateHome, "buzz-antigravity"), binDir, writeBin, runCmd, runProc, runFile,
    createSqliteDb: (p, sql) => { const db = new DatabaseSync(p); try { db.exec(sql); } finally { db.close(); } },
    createTarball: (dir, name, out = join(root, "rel.tar.gz")) => (execTool("tar", ["-czf", out, "-C", dir, name]), out),
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  };
}
