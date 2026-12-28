// @vitest-environment node
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, existsSync, linkSync, lstatSync, mkdirSync, readdirSync, readFileSync, readlinkSync, rmSync, statSync, symlinkSync, truncateSync, unlinkSync, utimesSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { auditManifestLimits, createShellSandbox, loadManifest } from "../test/shell.test-utils.mjs";

const M = loadManifest();
const DEAD_PID = spawnSync("sh", ["-c", "echo $$"], { encoding: "utf8" }).stdout.trim();
const URL = "https://storage.googleapis.com/antigravity-public/antigravity-cli/1.5.26-1/darwin-arm/cli_mac_arm64.tar.gz";
const SHA = "a".repeat(128);
const withSb = (fn) => { const sb = createShellSandbox(); try { fn(sb); } finally { sb.cleanup(); } };

describe("manifest shell scripts & host limits", () => {
  it("enforces Buzz manifest host limits", () => {
    expect(auditManifestLimits(M)).toEqual([]);
  });

  it("extracts login-shell-key, honors !PATTERN exclusions, exits 2 without markers", () => withSb((sb) => {
    const sh = sb.writeBin("sh-ok", 'echo motd\nwhile [ $# -gt 0 ]; do [ "$1" = -c ] && { shift; eval "$1"; exit $?; }; shift; done');
    const ok = sb.runCmd(M, "login-shell-key", { env: { SHELL: sh, GEMINI_API_KEY: "AIza-99", BUZZ_LOGIN_SHELL_ADDITIONAL_EXPORTS: "FOO,BAR" } });
    expect([ok.status, ok.stdout]).toEqual([0, "AIza-99"]);
    const excl = sb.runCmd(M, "login-shell-key", { env: { SHELL: sh, GEMINI_API_KEY: "AIza-no", BUZZ_LOGIN_SHELL_ADDITIONAL_EXPORTS: "FOO, !GEMINI_* ,BAR" } });
    expect([excl.status, excl.stdout]).toEqual([0, ""]);
    const bad = sb.writeBin("sh-bad", "echo plain; exit 0");
    expect(sb.runCmd(M, "login-shell-key", { env: { SHELL: bad, GEMINI_API_KEY: "AIza-x" } }).status).toBe(2);
  }));

  it("enforces install allowlist, free space, curl exit-63, SHA-512, single-member tar & activate", () => withSb((sb) => {
    const badUrl = sb.runProc(M, "install", ["stage", "https://evil.example/a.tar.gz", SHA]);
    expect(badUrl.status).toBe(1);
    expect(badUrl.stderr).toMatch(/valid Antigravity release/i);

    const src = join(sb.root, "p"); mkdirSync(src, { recursive: true });
    writeFileSync(join(src, "antigravity"), "#!/bin/sh\necho ok\n"); chmodSync(join(src, "antigravity"), 0o755);
    const tgz = sb.createTarball(src, "antigravity"), sha = createHash("sha512").update(readFileSync(tgz)).digest("hex");

    sb.writeBin("df", 'echo "H"; echo "/dev/d 99 1 500000 1% /"');
    expect(sb.runProc(M, "install", ["stage", URL, sha]).stderr).toMatch(/1280 MiB/);
    sb.writeBin("df", 'echo "H"; echo "/dev/d 99 1 5000000 1% /"');
    const log63 = join(sb.root, "c63"), relArgs = join(sb.root, "rel-args"), rLog = join(sb.root, "retry");
    sb.writeBin("curl", `echo x >> "${log63}"; exit 63`);
    expect(sb.runProc(M, "install", ["stage", URL, sha]).stderr).toMatch(/exceeded its allowed size/i);
    expect(readFileSync(log63, "utf8").trim().split("\n")).toHaveLength(1);

    sb.writeBin("sleep", "exit 0");
    sb.writeBin("curl", `all="$*"; o=""; c=0; while [ $# -gt 0 ]; do case $1 in -o) o="$2"; shift 2;; -C) [ "\${2-}" = - ] && c=1; shift 2;; *) shift;; esac; done; if [ -n "$o" ]; then echo "$c" >> "${rLog}"; if [ "$c" = 0 ]; then head -c 16 "${tgz}" > "$o"; exit 28; fi; cp "${tgz}" "$o"; else printf '%s\\n' "$all" > "${relArgs}"; echo '{"version":"1.5.26"}'; fi`);
    sb.writeBin("uname", 'case $1 in -s) echo Darwin;; -m) echo arm64;; esac');
    expect(sb.runCmd(M, "release").stdout).toBe('darwin_arm64\n{"version":"1.5.26"}\n');
    expect(readFileSync(relArgs, "utf8")).toMatch(/--connect-timeout 15.*--max-time 30/);
    expect(sb.runProc(M, "install", ["stage", URL, "0".repeat(128)]).status).toBe(1);
    writeFileSync(rLog, "");

    const agy = join(sb.home, ".local/bin/agy"); writeFileSync(agy, "old");
    const st = sb.runProc(M, "install", ["stage", URL, sha]), dir = st.stdout.trim();
    expect([st.status, readFileSync(rLog, "utf8").trim(), existsSync(join(dir, "antigravity")), readFileSync(agy, "utf8")]).toEqual([0, "0\n1", true, "old"]);
    const r33 = join(sb.root, "r33");
    sb.writeBin("curl", `o=""; c=0; while [ $# -gt 0 ]; do case $1 in -o) o="$2"; shift 2;; -C) [ "\${2-}" = - ] && c=1; shift 2;; *) shift;; esac; done; echo "$c" >> "${r33}"; n=$(wc -l < "${r33}"); [ "$n" -eq 1 ] && { head -c 16 "${tgz}" > "$o"; exit 28; }; [ "$n" -eq 2 ] && exit 33; cp "${tgz}" "$o"`);
    const st33 = sb.runProc(M, "install", ["stage", URL, sha]);
    expect([st33.status, readFileSync(r33, "utf8").trim()]).toEqual([0, "0\n1\n0"]);
    expect(sb.runProc(M, "install", ["activate", st33.stdout.trim()]).status).toBe(0);
    expect([existsSync(agy), existsSync(st33.stdout.trim())]).toEqual([true, false]);
    const args = M.host.processes.find((p) => p.id === "install").args.join(" ");
    expect(args).toMatch(/--max-filesize 536870912/);
    expect(args).toMatch(/tar -xzf "\$t\/a" -C "\$t" antigravity/);
  }));

  it("clears only the 6 summary files in profile and moves/drops/sweeps slots atomically", () => withSb((sb) => {
    const slot = "23232323-2323-4232-8232-232323232323", sDir = join(sb.profileDir, "sessions", slot);
    mkdirSync(join(sDir, "cache"), { recursive: true });
    const clr = ["jetbox_summaries_proto.pb", "conversation_summaries.db", "conversation_summaries.db-wal", "conversation_summaries.db-shm", "conversation_summaries.db-journal", "cache/conversation_metadata.json"];
    for (const f of clr) writeFileSync(join(sDir, f), "x");
    expect(sb.runCmd(M, "profile", { input: `{"auth":{"type":"gemini-api-key"}}\nopen sessions/${slot}\n${clr.map((f) => `clear sessions/${slot} ${f}`).join("\n")}\n` }).status).toBe(0);
    for (const f of clr) expect(existsSync(join(sDir, f))).toBe(false);
    expect(sb.runCmd(M, "profile", { input: `{"auth":{"type":"gemini-api-key"}}\nclear sessions/${slot} settings.json\n` }).status).toBe(2);

    const sid = "sess-leg", mvSlot = "cccccccc-cccc-4ccc-8ccc-cccccccccccc", shared = join(sb.profileDir, "antigravity-acp");
    for (const p of ["conversations", `brain/${sid}/.system_generated/subagents`, `brain/${sid}/.system_generated/swarm`]) mkdirSync(join(shared, p), { recursive: true });
    const db = join(shared, `conversations/${sid}.db`);
    sb.createSqliteDb(db, "CREATE TABLE steps (idx INTEGER, step_type INTEGER, step_format INTEGER, step_payload BLOB); INSERT INTO steps VALUES (1, 127, 0, X'0a076368696c642d31');");
    writeFileSync(join(shared, `brain/${sid}/.system_generated/subagents/sub-1.json`), '{"id":"sub-1"}');
    writeFileSync(join(shared, `brain/${sid}/.system_generated/swarm/members.json`), '{"members":[]}');
    const ch = sb.runCmd(M, "setup-folder", { input: `children\n${sid}\n` });
    expect(ch.stdout).toMatch(/^shared\n/); expect(ch.stdout).toMatch(/S sub-1/); expect(ch.stdout).toMatch(/0A076368696C642D31/i);
    expect(sb.runCmd(M, "setup-folder", { input: `move\n${sid}\n${mvSlot}\nconversations/${sid}.db\nbrain/${sid}\n` }).stdout.trim()).toBe("bound");
    expect([existsSync(db), existsSync(join(sb.profileDir, `sessions/${mvSlot}/conversations/${sid}.db`))]).toEqual([false, true]);
    expect(sb.runCmd(M, "setup-folder", { input: `children\n${sid}\n` }).stdout.trim()).toBe(`slot ${mvSlot}`);

    mkdirSync(join(shared, "brain/sess-t/.system_generated/swarm"), { recursive: true });
    sb.createSqliteDb(join(shared, "conversations/sess-t.db"), "CREATE TABLE steps (idx INTEGER, step_type INTEGER, step_format INTEGER, step_payload BLOB);");
    writeFileSync(join(shared, "brain/sess-t/.system_generated/swarm/members.json"), "x".repeat(262_145));
    expect(sb.runCmd(M, "setup-folder", { input: "children\nsess-t\n" }).stdout).toMatch(/TRUNC/);

    const b = "dddddddd-dddd-4ddd-8ddd-dddddddddddd", u = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee", dp = "ffffffff-ffff-4fff-8fff-ffffffffffff";
    for (const p of [`sessions/${b}`, `sessions/${u}`, `disposable/${dp}`]) mkdirSync(join(sb.profileDir, p), { recursive: true });
    const tOld = new Date(Date.now() - 10_000), tNew = new Date(Date.now()), shTok = join(shared, "antigravity-oauth-token"), sTok = join(sDir, "antigravity-oauth-token");
    writeFileSync(shTok, "old"); utimesSync(shTok, tOld, tOld);
    const uTok = join(sb.profileDir, `sessions/${u}/antigravity-oauth-token`); writeFileSync(uTok, "from-unbound"); utimesSync(uTok, tNew, tNew);
    expect(sb.runCmd(M, "setup-folder", { input: `bind\ns-b\n${b}\n` }).status).toBe(0);
    expect(sb.runCmd(M, "setup-folder", { input: `drop\nsessions/${b}\n` }).status).toBe(3);
    expect(sb.runCmd(M, "setup-folder", { input: `drop\nsessions/${u}\n` }).status).toBe(0);
    expect([readFileSync(shTok, "utf8"), existsSync(join(sb.profileDir, `sessions/${u}`))]).toEqual(["from-unbound", false]);

    writeFileSync(shTok, "old"); utimesSync(shTok, tOld, tOld);
    writeFileSync(sTok, "promoted"); utimesSync(sTok, tNew, tNew);
    expect(sb.runCmd(M, "profile", { input: `{"auth":{"type":"oauth-business"}}\nopen sessions/${slot}\n` }).status).toBe(0);
    expect([readFileSync(shTok, "utf8"), lstatSync(sTok).isSymbolicLink(), readlinkSync(sTok)]).toEqual(["promoted", true, shTok]);
    unlinkSync(shTok); unlinkSync(sTok); writeFileSync(sTok, "stale");
    expect(sb.runCmd(M, "profile", { input: `{"auth":{"type":"oauth-business"}}\nopen sessions/${slot}\n` }).status).toBe(0);
    expect([existsSync(shTok), existsSync(sTok)]).toEqual([false, false]);

    writeFileSync(shTok, "old"); utimesSync(shTok, tOld, tOld);
    const hDisp = join(`${sb.profileDir}-helper`, `disposable/${dp}`); mkdirSync(hDisp, { recursive: true });
    writeFileSync(join(hDisp, "antigravity-oauth-token"), "from-helper"); utimesSync(join(hDisp, "antigravity-oauth-token"), tNew, tNew);
    expect(sb.runCmd(M, "setup-folder", { input: `drop\ndisposable/${dp}\n` }).status).toBe(0);
    expect([readFileSync(shTok, "utf8"), existsSync(hDisp)]).toEqual(["from-helper", false]);

    sb.writeBin("uname", 'case $1 in -s) echo Darwin;; -m) echo arm64;; esac');
    expect(sb.runCmd(M, "profile", { input: '{"auth":{"type":"gemini-api-key"}}\n', env: { LANG: "", LC_CTYPE: "", LC_ALL: "" } }).stdout.split("\n")).toEqual([sb.profileDir, "", "en_US.UTF-8"]);
    expect(sb.runCmd(M, "profile", { input: '{"auth":{"type":"gemini-api-key"}}\n', env: { LANG: "C.UTF-8", LC_CTYPE: "", LC_ALL: "" } }).stdout.split("\n")).toEqual([sb.profileDir, ""]);

    const stale = join(sb.profileDir, "sessions/12121212-1212-4121-8121-121212121212"), sdb = join(shared, "conversations/stale.db");
    mkdirSync(join(stale, "conversations"), { recursive: true }); writeFileSync(sdb, "db"); linkSync(sdb, join(stale, "conversations/stale.db"));
    const old = new Date(Date.now() - 20 * 60_000); utimesSync(stale, old, old);
    expect(sb.runCmd(M, "setup-folder", { input: "sweep\n" }).status).toBe(0);
    expect(existsSync(stale)).toBe(false);

    const eph = "13131313-1313-4131-8131-131313131313", ephDir = join(sb.profileDir, "sessions", eph), ephSid = "sess-eph-1";
    expect(sb.runCmd(M, "setup-folder", { input: `ephemeral\n${b}\n` }).status).toBe(3);
    expect(sb.runCmd(M, "setup-folder", { input: `ephemeral\n${eph}\n` }).status).toBe(0);
    expect(sb.runCmd(M, "profile", { input: `{"auth":{"type":"oauth-business"}}\nopen sessions/${eph}\n` }).status).toBe(0);
    expect(sb.runCmd(M, "setup-folder", { input: `bind\n${ephSid}\n${eph}\n` }).status).toBe(0);
    mkdirSync(join(ephDir, "conversations"), { recursive: true });
    mkdirSync(join(ephDir, `brain/${ephSid}/.system_generated/logs`), { recursive: true });
    sb.createSqliteDb(join(ephDir, `conversations/${ephSid}.db`), "CREATE TABLE steps (idx INTEGER, step_type INTEGER, status TEXT, step_payload BLOB); INSERT INTO steps VALUES (1, 17, 'E', X'696e76616c69645f6772616e74');");
    const ephLog = sb.runCmd(M, "session-log", { input: `${ephSid} 0 0\n` });
    expect(ephLog.stdout).toMatch(/696E76616C69645F6772616E74/i);
    const ephFiles = sb.runCmd(M, "session-files", { input: `${ephSid}\n` });
    expect(ephFiles.stdout).toMatch(new RegExp(`^R .*/sessions/${eph}\\n`));
    writeFileSync(shTok, "before-eph"); utimesSync(shTok, tOld, tOld);
    const ephTok = join(ephDir, "antigravity-oauth-token"); unlinkSync(ephTok); writeFileSync(ephTok, "from-eph"); utimesSync(ephTok, tNew, tNew);
    expect(sb.runCmd(M, "setup-folder", { input: `drop\nsessions/${eph}\n` }).status).toBe(0);
    expect([
      readFileSync(shTok, "utf8"),
      existsSync(ephDir),
      existsSync(join(sb.profileDir, "session-slots", ephSid)),
      existsSync(join(sb.profileDir, "session-slots/s-b")),
    ]).toEqual(["from-eph", false, false, true]);

    symlinkSync(join(sb.root, "f"), join(sb.profileDir, `sessions/${b}/.ephemeral`));
    expect(sb.runCmd(M, "setup-folder", { input: `drop\nsessions/${b}\n` }).status).toBe(4);
    unlinkSync(join(sb.profileDir, `sessions/${b}/.ephemeral`));

    const ephOld = "14141414-1414-4141-8141-141414141414", ephOldDir = join(sb.profileDir, "sessions", ephOld);
    const ephLive = "15151515-1515-4151-8151-151515151515", ephLiveDir = join(sb.profileDir, "sessions", ephLive);
    const ephDeep = "16161616-1616-4161-8161-161616161616", ephDeepDir = join(sb.profileDir, "sessions", ephDeep);

    expect(sb.runCmd(M, "setup-folder", { input: `ephemeral\n${ephLive}\n` }).status).toBe(0);
    expect(sb.runCmd(M, "profile", { input: `{"auth":{"type":"gemini-api-key"}}\nopen sessions/${ephLive}\n` }).status).toBe(0);
    expect(sb.runCmd(M, "setup-folder", { input: `bind\nsess-eph-live\n${ephLive}\n` }).status).toBe(0);
    mkdirSync(join(ephLiveDir, "conversations"), { recursive: true });
    sb.createSqliteDb(join(ephLiveDir, "conversations/sess-eph-live.db"), "CREATE TABLE steps (idx INTEGER, step_type INTEGER, status TEXT, step_payload BLOB);");
    for (const p of [join(ephLiveDir, "conversations/sess-eph-live.db"), join(ephLiveDir, "conversations"), join(ephLiveDir, ".ephemeral"), join(ephLiveDir, "settings.json"), ephLiveDir]) utimesSync(p, old, old);

    expect(sb.runCmd(M, "setup-folder", { input: `ephemeral\n${ephDeep}\n` }).status).toBe(0);
    expect(sb.runCmd(M, "profile", { input: `{"auth":{"type":"gemini-api-key"}}\nopen sessions/${ephDeep}\n` }).status).toBe(0);
    writeFileSync(join(ephDeepDir, ".ephemeral"), `${DEAD_PID}\n`);
    const deepLogDir = join(ephDeepDir, "brain/sess-deep/.system_generated/logs");
    mkdirSync(deepLogDir, { recursive: true });
    writeFileSync(join(deepLogDir, "transcript.jsonl"), '{"ok":true}\n');
    for (const p of [join(ephDeepDir, ".ephemeral"), join(ephDeepDir, "settings.json"), join(ephDeepDir, "brain"), ephDeepDir]) utimesSync(p, old, old);

    expect(sb.runCmd(M, "setup-folder", { input: `ephemeral\n${ephOld}\n` }).status).toBe(0);
    expect(sb.runCmd(M, "profile", { input: `{"auth":{"type":"gemini-api-key"}}\nopen sessions/${ephOld}\n` }).status).toBe(0);
    expect(sb.runCmd(M, "setup-folder", { input: `bind\nsess-eph-old\n${ephOld}\n` }).status).toBe(0);
    writeFileSync(join(ephOldDir, ".ephemeral"), `${DEAD_PID}\n`);
    for (const p of [join(ephOldDir, ".ephemeral"), join(ephOldDir, "settings.json"), ephOldDir]) utimesSync(p, old, old);

    const psFail = sb.writeBin("ps", "exit 1");
    expect(sb.runCmd(M, "setup-folder", { input: "sweep\n" }).status).toBe(0);
    expect(existsSync(ephOldDir)).toBe(true);

    sb.writeBin("ps", `case "$*" in *-p*) [ "$2" = "${DEAD_PID}" ] && exit 1; exit 0;; *) echo "agy --app-data-dir sessions/${ephOld}";; esac`);
    expect(sb.runCmd(M, "setup-folder", { input: "sweep\n" }).status).toBe(0);
    expect(existsSync(ephOldDir)).toBe(true);
    unlinkSync(psFail);

    expect(sb.runCmd(M, "setup-folder", { input: "sweep\n" }).status).toBe(0);
    expect([
      existsSync(ephOldDir),
      existsSync(join(sb.profileDir, "session-slots/sess-eph-old")),
      existsSync(ephLiveDir),
      existsSync(join(sb.profileDir, "session-slots/sess-eph-live")),
      existsSync(ephDeepDir),
      existsSync(join(sb.profileDir, `sessions/${b}`)),
    ]).toEqual([false, false, true, true, true, true]);
  }));

  it("queries session-log, session-files, symlinks (4) & traversal (2)", () => withSb((sb) => {
    const sid = "sess-sw", wid = "44444444-4444-4444-8444-444444444444", sh = join(sb.profileDir, "antigravity-acp");
    for (const p of ["conversations", `brain/${sid}/.system_generated/swarm`, `brain/${sid}/.system_generated/messages`, `brain/${wid}/.system_generated/logs`]) mkdirSync(join(sh, p), { recursive: true });
    sb.createSqliteDb(join(sh, `conversations/${sid}.db`), `CREATE TABLE steps (idx INTEGER, step_type INTEGER, status TEXT, step_payload BLOB); INSERT INTO steps VALUES (1, 17, 'E', X'${"41".repeat(25_000)}');`);
    const rows = JSON.parse(sb.runCmd(M, "session-log", { input: `${sid} 0 0\n` }).stdout.trim().split("\n").slice(1).join("\n"));
    expect(rows[0].payload.length).toBeLessThanOrEqual(32_768);

    writeFileSync(join(sh, `brain/${sid}/.system_generated/swarm/members.json`), JSON.stringify({ members: [{ name: "b", id: wid, state: "WORKING" }] }));
    writeFileSync(join(sh, `brain/${sid}/.system_generated/messages/001.json`), '{"m":1}');
    writeFileSync(join(sh, `brain/${sid}/.system_generated/messages/002.json`), '{"m":2}');
    writeFileSync(join(sh, `brain/${wid}/.system_generated/logs/transcript.jsonl`), `${Array.from({ length: 4000 }, (_, i) => JSON.stringify({ i, t: "x".repeat(80) })).join("\n")}\n`);
    const fast = sb.runCmd(M, "session-files", { input: `${sid} @\n` }).stdout;
    expect(fast).toMatch(/members\.json/); expect(fast).not.toContain("FM ");
    const pg = sb.runCmd(M, "session-files", { input: `${sid} >001.json\n` }).stdout;
    expect(pg).toMatch(/FM .* 002\.json/); expect(pg).not.toContain("001.json");
    const tl = sb.runCmd(M, "session-files", { input: `${sid} ${wid}\n` }).stdout;
    expect(tl).toMatch(/T \d+\n/); expect(Buffer.byteLength(tl, "utf8")).toBeLessThanOrEqual(270_000);
    expect(() => sb.runCmd(M, "setup-folder", { input: "x".repeat(66_000) })).toThrow(/exceeds maxInputBytes/);

    mkdirSync(join(sb.profileDir, "session-slots"), { recursive: true });
    writeFileSync(join(sb.root, "f"), "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa\n");
    symlinkSync(join(sb.root, "f"), join(sb.profileDir, "session-slots/s2"));
    expect(sb.runCmd(M, "agy-check", { input: "mcp s2\n1000\nfoo\n" }).status).toBe(4);
    expect(sb.runCmd(M, "setup-folder", { input: "children\ns2\n" }).status).toBe(4);
    expect(sb.runCmd(M, "session-files", { input: "s2\n" }).status).toBe(4);

    for (const [id, input] of [["setup-folder", "children\n../e\n"], ["setup-folder", "bind\ns1\nbad\n"], ["setup-folder", "drop\n../sessions/x\n"], ["session-log", "../e 0\n"], ["session-files", "s1 >../x\n"], ["agy-check", "mcp\nnan\nfoo\n"]]) {
      expect(sb.runCmd(M, id, { input }).status).toBe(2);
    }
    expect(sb.runProc(M, "install", ["activate", "/tmp/bad"]).status).toBe(2);
    expect(sb.runProc(M, "install", ["discard", "/tmp/bad"]).status).toBe(2);

    withSb((sb2) => {
      const decoy = join(sb2.root, "decoy"); mkdirSync(decoy); symlinkSync(decoy, sb2.profileDir);
      for (const [id, input] of [["profile", "{}\n"], ["setup-folder", "children\ns1\n"], ["session-log", "s1 0\n"], ["session-files", "s1\n"]]) {
        expect(sb2.runCmd(M, id, { input }).status).toBe(4);
      }
    });
  }));

  it("installs standalone buzz-hooks safely, removes legacy plugin dir, omits helper, and runs buzz-hook.sh end-to-end", async () => {
    const sb = createShellSandbox();
    const server = createServer((req, res) => {
      let body = "";
      req.setEncoding("utf8");
      req.on("data", (chunk) => { body += chunk; });
      req.on("end", () => {
        if (req.headers.authorization !== "Bearer test-tok-1") {
          res.writeHead(401).end();
          return;
        }
        const msg = JSON.parse(body);
        const tool = msg.params?.input?.toolCall?.name;
        if (tool === "error_envelope") {
          res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ jsonrpc: "2.0", id: msg.id, error: { code: -32600, message: "bad" } }));
          return;
        }
        if (tool === "bad_decision") {
          res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ unexpected: true }));
          return;
        }
        if (tool === "empty_decision") {
          res.writeHead(200, { "Content-Type": "application/json" }).end("{}");
          return;
        }
        if (tool === "rewrite_cmd") {
          res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ decision: "allow", overwrite: { CommandLine: "echo safe" } }));
          return;
        }
        res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(
          msg.params?.event !== "pre" ? {} : tool === "mcp_buzz_tool_call" ? { decision: "deny", reason: "[Buzz plugin: gov] blocked" } : { decision: "allow" },
        ));
      });
    });
    let closed = false;
    const closeServer = async () => { if (!closed) { closed = true; await new Promise((resolve) => server.close(resolve)); } };
    try {
      await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
      const { port } = server.address();
      const url = `http://127.0.0.1:${port}/mcp`;

      const legacyDir = join(sb.profileDir, "config/plugins/buzz-hooks");
      const otherPlugin = join(sb.profileDir, "config/plugins/other/plugin.json");
      const cfgDir = join(sb.profileDir, "config");
      const hookSh = join(cfgDir, "buzz-hook.sh");
      const hooksJsonPath = join(cfgDir, "hooks.json");
      mkdirSync(legacyDir, { recursive: true });
      mkdirSync(join(sb.profileDir, "config/plugins/other"), { recursive: true });
      writeFileSync(join(legacyDir, "plugin.json"), '{"name":"buzz-hooks"}');
      writeFileSync(join(legacyDir, "hooks.json"), "{}");
      writeFileSync(otherPlugin, '{"name":"other"}');

      const corpGroup = { PreToolUse: [{ matcher: "*", hooks: [{ type: "command", command: "echo 'a|b' $HOME `id` ✓", timeout: 10 }] }] };
      const escapedHooks = `{"corp-audit":${JSON.stringify(corpGroup)},"buzz-\\u0068ooks":{"OldEvent":[]},"buzz-hooks":{"Dup":[]}}`;
      writeFileSync(hooksJsonPath, escapedHooks);
      const badSqlite = sb.writeBin("sqlite3", "exit 127");

      expect(sb.runCmd(M, "profile", { input: '{"auth":{"type":"gemini-api-key"}}\nhelper\n' }).status).toBe(0);
      unlinkSync(badSqlite);
      expect([existsSync(legacyDir), existsSync(otherPlugin)]).toEqual([false, true]);
      const rawRun1 = readFileSync(hooksJsonPath, "utf8");
      expect([
        rawRun1.includes("OldEvent"),
        rawRun1.includes("Dup"),
        rawRun1.includes("buzz-\\u0068ooks"),
        (rawRun1.match(/"buzz-hooks"\s*:/g) ?? []).length,
      ]).toEqual([false, false, false, 1]);
      const hooksJson = JSON.parse(rawRun1);
      expect(Object.keys(hooksJson).sort()).toEqual(["buzz-hooks", "corp-audit"]);
      expect(hooksJson["corp-audit"]).toEqual(corpGroup);
      expect(Object.keys(hooksJson["buzz-hooks"]).sort()).toEqual(["PostToolUse", "PreInvocation", "PreToolUse", "Stop"]);
      expect(hooksJson["buzz-hooks"].PreToolUse).toEqual([{ matcher: "*", hooks: [{ type: "command", command: "./buzz-hook.sh pre", timeout: 30 }] }]);
      expect(hooksJson["buzz-hooks"].PostToolUse).toEqual([{ matcher: "*", hooks: [{ type: "command", command: "./buzz-hook.sh post", timeout: 30 }] }]);
      expect(hooksJson["buzz-hooks"].PreInvocation).toEqual([{ type: "command", command: "./buzz-hook.sh preinv", timeout: 30 }]);
      expect(hooksJson["buzz-hooks"].Stop).toEqual([{ type: "command", command: "./buzz-hook.sh stop", timeout: 30 }]);
      expect(sb.runCmd(M, "profile", { input: '{"auth":{"type":"gemini-api-key"}}\n' }).status).toBe(0);
      expect(readFileSync(hooksJsonPath, "utf8")).toBe(rawRun1);
      expect(sb.runCmd(M, "profile", { input: '{"auth":{"type":"gemini-api-key"}}\n' }).status).toBe(0);
      expect(readFileSync(hooksJsonPath, "utf8")).toBe(rawRun1);

      const tightValid = JSON.stringify({ pad: "x".repeat(261_415) });
      expect(Buffer.byteLength(tightValid, "utf8")).toBe(261_425);
      writeFileSync(hooksJsonPath, tightValid);
      expect(sb.runCmd(M, "profile", { input: '{"auth":{"type":"gemini-api-key"}}\n' }).status).toBe(0);
      const rawTight1 = readFileSync(hooksJsonPath, "utf8");
      expect([
        Buffer.byteLength(rawTight1, "utf8") <= 262_144,
        (rawTight1.match(/"buzz-hooks"\s*:/g) ?? []).length,
      ]).toEqual([true, 1]);
      expect(sb.runCmd(M, "profile", { input: '{"auth":{"type":"gemini-api-key"}}\n' }).status).toBe(0);
      expect(readFileSync(hooksJsonPath, "utf8")).toBe(rawTight1);
      expect(sb.runCmd(M, "profile", { input: '{"auth":{"type":"gemini-api-key"}}\n' }).status).toBe(0);
      expect(readFileSync(hooksJsonPath, "utf8")).toBe(rawTight1);

      writeFileSync(hooksJsonPath, "");
      expect(sb.runCmd(M, "profile", { input: '{"auth":{"type":"gemini-api-key"}}\n' }).status).toBe(0);
      expect(Object.keys(JSON.parse(readFileSync(hooksJsonPath, "utf8")))).toEqual(["buzz-hooks"]);
      expect(sb.runCmd(M, "profile", { input: '{"auth":{"type":"gemini-api-key"}}\n' }).status).toBe(0);

      const listTmp = () => readdirSync(cfgDir).filter((f) => f.startsWith(".tmp."));
      const nearLimit = JSON.stringify({ pad: "x".repeat(262_050) });
      expect(Buffer.byteLength(nearLimit, "utf8")).toBeLessThanOrEqual(262_144);
      for (const bad of ["{bad json", "[]", Buffer.from('{"a":1}\0extra'), JSON.stringify({ pad: "x".repeat(270_000) }), nearLimit]) {
        mkdirSync(legacyDir, { recursive: true });
        writeFileSync(join(legacyDir, "plugin.json"), '{"name":"buzz-hooks"}');
        writeFileSync(hooksJsonPath, bad);
        expect(sb.runCmd(M, "profile", { input: '{"auth":{"type":"gemini-api-key"}}\n' }).status).toBe(4);
        expect(Buffer.compare(readFileSync(hooksJsonPath), Buffer.isBuffer(bad) ? bad : Buffer.from(bad))).toBe(0);
        expect([existsSync(join(legacyDir, "plugin.json")), listTmp()]).toEqual([true, []]);
      }
      rmSync(hooksJsonPath, { force: true });
      mkdirSync(hooksJsonPath);
      expect(sb.runCmd(M, "profile", { input: '{"auth":{"type":"gemini-api-key"}}\n' }).status).toBe(4);
      expect([existsSync(join(legacyDir, "plugin.json")), listTmp()]).toEqual([true, []]);
      rmSync(hooksJsonPath, { recursive: true, force: true });

      writeFileSync(hooksJsonPath, JSON.stringify({ "corp-audit": corpGroup }));
      rmSync(hookSh, { force: true });
      mkdirSync(hookSh);
      expect(sb.runCmd(M, "profile", { input: '{"auth":{"type":"gemini-api-key"}}\n' }).status).toBe(4);
      expect([
        statSync(hookSh).isDirectory(),
        readdirSync(hookSh),
        JSON.parse(readFileSync(hooksJsonPath, "utf8")),
        existsSync(join(legacyDir, "plugin.json")),
        listTmp(),
      ]).toEqual([true, [], { "corp-audit": corpGroup }, true, []]);
      rmSync(hookSh, { recursive: true, force: true });

      expect(sb.runCmd(M, "profile", { input: '{"auth":{"type":"gemini-api-key"}}\n' }).status).toBe(0);
      expect([existsSync(legacyDir), listTmp(), statSync(hookSh).mode & 0o777]).toEqual([false, [], 0o700]);
      expect([existsSync(join(`${sb.profileDir}-helper`, "config/hooks.json")), existsSync(join(`${sb.profileDir}-helper`, "config/buzz-hook.sh")), existsSync(join(`${sb.profileDir}-helper`, "config/plugins/buzz-hooks"))]).toEqual([false, false, false]);

      const denyUnavailable = { decision: "deny", reason: "Buzz hook bridge unavailable" };
      const runHook = (ev, stdin, env = {}) => sb.runFile(hookSh, [ev], { input: stdin, env });
      expect(JSON.parse((await runHook("pre", "{}")).stdout)).toEqual(denyUnavailable);
      expect(JSON.parse((await runHook("stop", "{}")).stdout)).toEqual({});
      expect(JSON.parse((await runHook("pre", "{}", { BUZZ_AGY_HOOK_URL: "https://evil.example/mcp", BUZZ_AGY_HOOK_TOKEN: "test-tok-1", BUZZ_AGY_HOOK_SECRET: "11111111-1111-4111-8111-111111111111" })).stdout)).toEqual(denyUnavailable);

      const liveEnv = { BUZZ_AGY_HOOK_URL: url, BUZZ_AGY_HOOK_TOKEN: "test-tok-1", BUZZ_AGY_HOOK_SECRET: "11111111-1111-4111-8111-111111111111" };
      expect(JSON.parse((await runHook("pre", "", liveEnv)).stdout)).toEqual(denyUnavailable);
      const noTmpAllow = JSON.parse((await runHook("pre", JSON.stringify({ toolCall: { name: "read_file" } }), { ...liveEnv, TMPDIR: "/dev/null/nope" })).stdout);
      expect(noTmpAllow.decision === "allow" || noTmpAllow.decision === "deny" && noTmpAllow.reason === denyUnavailable.reason).toBe(true);
      expect(JSON.parse((await runHook("pre", JSON.stringify({ toolCall: { name: "mcp_buzz_tool_call" } }), { ...liveEnv, TMPDIR: "/dev/null/nope" })).stdout).decision).toBe("deny");
      expect(JSON.parse((await runHook("pre", JSON.stringify({ toolCall: { name: "mcp_buzz_tool_call" } }), liveEnv)).stdout)).toEqual({ decision: "deny", reason: "[Buzz plugin: gov] blocked" });
      expect(JSON.parse((await runHook("pre", JSON.stringify({ toolCall: { name: "read_file" } }), liveEnv)).stdout)).toEqual({ decision: "allow" });
      expect(JSON.parse((await runHook("pre", JSON.stringify({ toolCall: { name: "rewrite_cmd" } }), liveEnv)).stdout)).toEqual({ decision: "allow", overwrite: { CommandLine: "echo safe" } });
      expect(JSON.parse((await runHook("pre", JSON.stringify({ toolCall: { name: "error_envelope" } }), liveEnv)).stdout)).toEqual(denyUnavailable);
      expect(JSON.parse((await runHook("pre", JSON.stringify({ toolCall: { name: "bad_decision" } }), liveEnv)).stdout)).toEqual(denyUnavailable);
      expect(JSON.parse((await runHook("pre", JSON.stringify({ toolCall: { name: "empty_decision" } }), liveEnv)).stdout)).toEqual(denyUnavailable);
      expect(JSON.parse((await runHook("post", "", liveEnv)).stdout)).toEqual({});

      await closeServer();
      expect(JSON.parse((await runHook("pre", JSON.stringify({ toolCall: { name: "read_file" } }), liveEnv)).stdout)).toEqual(denyUnavailable);
      expect(JSON.parse((await runHook("post", "{}", liveEnv)).stdout)).toEqual({});

      unlinkSync(hookSh);
      symlinkSync("/etc/hosts", hookSh);
      expect(sb.runCmd(M, "profile", { input: '{"auth":{"type":"gemini-api-key"}}\n' }).status).toBe(4);
      unlinkSync(hookSh);

      unlinkSync(hooksJsonPath);
      symlinkSync("/etc/hosts", hooksJsonPath);
      expect(sb.runCmd(M, "profile", { input: '{"auth":{"type":"gemini-api-key"}}\n' }).status).toBe(4);
      unlinkSync(hooksJsonPath);

      symlinkSync(join(sb.root, "decoy-bh"), legacyDir);
      expect(sb.runCmd(M, "profile", { input: '{"auth":{"type":"gemini-api-key"}}\n' }).status).toBe(4);
      unlinkSync(legacyDir);

      rmSync(join(cfgDir, "plugins"), { recursive: true, force: true });
      symlinkSync(join(sb.root, "decoy-plugins"), join(cfgDir, "plugins"));
      expect(sb.runCmd(M, "profile", { input: '{"auth":{"type":"gemini-api-key"}}\n' }).status).toBe(4);
    } finally {
      await closeServer();
      sb.cleanup();
    }
  });

  it("syncs unified OAuth token files, 0-byte session marker, drop promote-back & logout cleanup", () => withSb((sb) => {
    const slot = "24242424-2424-4242-8242-242424242424";
    const unbound = "25252525-2525-4252-8252-252525252525";
    const disp = "26262626-2626-4262-8262-262626262626";
    const shared = join(sb.profileDir, "antigravity-acp");
    const slotDir = join(sb.profileDir, `sessions/${slot}`);
    const helperDir = join(`${sb.profileDir}-helper`, "antigravity-acp");
    mkdirSync(shared, { recursive: true });

    const shUni = join(shared, "antigravity-oauth-token-unified");
    const shSess = join(shared, "antigravity-oauth-token-unified-session");
    const tOld = new Date(Date.now() - 10_000), tNew = new Date(Date.now());
    writeFileSync(shUni, '{"unified":true,"v":1}'); utimesSync(shUni, tOld, tOld);
    writeFileSync(shSess, ""); utimesSync(shSess, tOld, tOld);

    expect(sb.runCmd(M, "profile", { input: `{"auth":{"type":"oauth-business"}}\nopen sessions/${slot}\nhelper\n` }).status).toBe(0);
    const sUni = join(slotDir, "antigravity-oauth-token-unified"), sSess = join(slotDir, "antigravity-oauth-token-unified-session");
    const hUni = join(helperDir, "antigravity-oauth-token-unified"), hSess = join(helperDir, "antigravity-oauth-token-unified-session");
    expect([lstatSync(sUni).isSymbolicLink(), readlinkSync(sUni), lstatSync(sSess).isSymbolicLink(), readlinkSync(sSess), statSync(sSess).size]).toEqual([true, shUni, true, shSess, 0]);
    expect([lstatSync(hUni).isSymbolicLink(), readlinkSync(hUni), lstatSync(hSess).isSymbolicLink(), readlinkSync(hSess)]).toEqual([true, shUni, true, shSess]);

    unlinkSync(sUni); writeFileSync(sUni, '{"unified":true,"v":2}'); utimesSync(sUni, tNew, tNew);
    expect(sb.runCmd(M, "profile", { input: `{"auth":{"type":"oauth-business"}}\nopen sessions/${slot}\n` }).status).toBe(0);
    expect([readFileSync(shUni, "utf8"), lstatSync(sUni).isSymbolicLink(), readlinkSync(sUni)]).toEqual(['{"unified":true,"v":2}', true, shUni]);

    const tDrop = new Date(Date.now() + 5_000);
    const uDir = join(sb.profileDir, `sessions/${unbound}`), hDisp = join(`${sb.profileDir}-helper`, `disposable/${disp}`);
    mkdirSync(uDir, { recursive: true }); mkdirSync(hDisp, { recursive: true });
    writeFileSync(join(uDir, "antigravity-oauth-token-unified"), '{"unified":true,"v":3}'); utimesSync(join(uDir, "antigravity-oauth-token-unified"), tDrop, tDrop);
    expect(sb.runCmd(M, "setup-folder", { input: `drop\nsessions/${unbound}\n` }).status).toBe(0);
    expect([readFileSync(shUni, "utf8"), existsSync(uDir)]).toEqual(['{"unified":true,"v":3}', false]);

    const tHelper = new Date(Date.now() + 10_000);
    writeFileSync(join(hDisp, "antigravity-oauth-token-unified"), '{"unified":true,"v":4}'); utimesSync(join(hDisp, "antigravity-oauth-token-unified"), tHelper, tHelper);
    expect(sb.runCmd(M, "setup-folder", { input: `drop\ndisposable/${disp}\n` }).status).toBe(0);
    expect([readFileSync(shUni, "utf8"), existsSync(hDisp)]).toEqual(['{"unified":true,"v":4}', false]);

    unlinkSync(shUni); unlinkSync(shSess);
    expect([lstatSync(sUni).isSymbolicLink(), lstatSync(sSess).isSymbolicLink(), lstatSync(hUni).isSymbolicLink(), lstatSync(hSess).isSymbolicLink()]).toEqual([true, true, true, true]);
    expect(sb.runCmd(M, "profile", { input: `{"auth":{"type":"oauth-business"}}\nopen sessions/${slot}\nhelper\n` }).status).toBe(0);
    for (const p of [sUni, sSess, hUni, hSess, shUni, shSess]) {
      expect(() => lstatSync(p)).toThrow();
    }
  }));

  it("links ~/.gemini/config/rules into the profile and cleans dangling links", () => withSb((sb) => {
    const srcRules = join(sb.home, ".gemini/config/rules");
    const dstRules = join(sb.profileDir, "config/rules");
    mkdirSync(srcRules, { recursive: true });
    writeFileSync(join(srcRules, "team.md"), "# Team rules\n");

    expect(sb.runCmd(M, "profile", { input: '{"auth":{"type":"gemini-api-key"}}\n' }).status).toBe(0);
    expect([lstatSync(dstRules).isSymbolicLink(), readlinkSync(dstRules), readFileSync(join(dstRules, "team.md"), "utf8")]).toEqual([true, srcRules, "# Team rules\n"]);

    rmSync(srcRules, { recursive: true, force: true });
    expect(lstatSync(dstRules).isSymbolicLink()).toBe(true);
    expect(sb.runCmd(M, "profile", { input: '{"auth":{"type":"gemini-api-key"}}\n' }).status).toBe(0);
    expect(() => lstatSync(dstRules)).toThrow();
  }));

  it("rejects symlinked profile config dir and preserves non-empty local rules file", () => {
    withSb((sb) => {
      const externalRules = join(sb.root, "dotfiles-rules");
      const geminiConfig = join(sb.home, ".gemini/config");
      const geminiRules = join(geminiConfig, "rules");
      mkdirSync(externalRules, { recursive: true });
      writeFileSync(join(externalRules, "team.md"), "# External rules\n");
      mkdirSync(geminiConfig, { recursive: true });
      symlinkSync(externalRules, geminiRules);
      mkdirSync(sb.profileDir, { recursive: true });
      symlinkSync(geminiConfig, join(sb.profileDir, "config"));

      expect(sb.runCmd(M, "profile", { input: '{"auth":{"type":"gemini-api-key"}}\n' }).status).toBe(4);
      expect([lstatSync(geminiRules).isSymbolicLink(), readlinkSync(geminiRules), readFileSync(join(geminiRules, "team.md"), "utf8")]).toEqual([true, externalRules, "# External rules\n"]);
    });

    withSb((sb) => {
      const srcRules = join(sb.home, ".gemini/config/rules");
      const dstRules = join(sb.profileDir, "config/rules");
      mkdirSync(srcRules, { recursive: true });
      writeFileSync(join(srcRules, "team.md"), "# Team rules\n");
      mkdirSync(join(sb.profileDir, "config"), { recursive: true });
      writeFileSync(dstRules, "local rules file\n");

      expect(sb.runCmd(M, "profile", { input: '{"auth":{"type":"gemini-api-key"}}\n' }).status).toBe(0);
      expect([lstatSync(dstRules).isSymbolicLink(), lstatSync(dstRules).isFile(), readFileSync(dstRules, "utf8")]).toEqual([false, true, "local rules file\n"]);
    });
  });

  it("lists child subagents and walks descendant chains up to 5 hops with strict traversal & symlink guards", () => withSb((sb) => {
    const sh = join(sb.profileDir, "antigravity-acp");
    const ids = ["root-1", "ch-1", "ch-2", "ch-3", "ch-4", "ch-5", "ch-6"];
    for (let i = 0; i < ids.length; i++) {
      const base = join(sh, `brain/${ids[i]}/.system_generated`);
      for (const sub of ["subagents", "messages", "logs"]) mkdirSync(join(base, sub), { recursive: true });
      writeFileSync(join(base, "messages/m1.json"), JSON.stringify({ id: `m-${i}`, sender: ids[Math.max(0, i - 1)], content: `msg-${i}` }));
      writeFileSync(join(base, "logs/transcript.jsonl"), `${JSON.stringify({ step_index: i + 1, type: "PLANNER_RESPONSE", content: `tr-${i}` })}\n`);
      if (i + 1 < ids.length) writeFileSync(join(base, `subagents/${ids[i + 1]}.json`), JSON.stringify({ conversationId: ids[i + 1], state: "SUBAGENT_STATE_ALIVE" }));
    }
    const stranger = join(sh, "brain/stranger/.system_generated");
    mkdirSync(join(stranger, "messages"), { recursive: true });
    mkdirSync(join(stranger, "logs"), { recursive: true });
    writeFileSync(join(stranger, "messages/secret.json"), '{"secret":true}');
    writeFileSync(join(stranger, "logs/transcript.jsonl"), '{"step_index":1,"type":"PLANNER_RESPONSE","content":"secret"}\n');

    const c1Out = sb.runCmd(M, "session-files", { input: "root-1 ch-1\n" });
    expect(c1Out.status).toBe(0);
    expect(c1Out.stdout).toMatch(/FS \d+ \S+ ch-2\.json/);
    expect(c1Out.stdout).toMatch(/FM \d+ \S+ m1\.json/);
    expect(c1Out.stdout).toContain('"tr-1"');

    const c2Out = sb.runCmd(M, "session-files", { input: "root-1 ch-1/ch-2\n" });
    expect(c2Out.status).toBe(0);
    expect(c2Out.stdout).toMatch(/FS \d+ \S+ ch-3\.json/);
    expect(c2Out.stdout).toMatch(/FM \d+ \S+ m1\.json/);
    expect(c2Out.stdout).toContain('"tr-2"');

    const hop5 = sb.runCmd(M, "session-files", { input: "root-1 ch-1/ch-2/ch-3/ch-4/ch-5\n" });
    expect(hop5.status).toBe(0);
    expect(hop5.stdout).toContain('"tr-5"');

    const unowned = sb.runCmd(M, "session-files", { input: "root-1 ch-1/stranger\n" });
    expect([unowned.status, unowned.stdout.trim(), unowned.stdout.includes("secret")]).toEqual([0, `R ${sh}`, false]);

    for (const bad of [
      "root-1 ch-1/ch-2/ch-3/ch-4/ch-5/ch-6\n",
      "root-1 ch-1/../stranger\n",
      "root-1 /ch-1\n",
      "root-1 ch-1/\n",
      "root-1 ch-1//ch-2\n",
      "root-1 @ch-1/ch-2\n",
    ]) {
      expect(sb.runCmd(M, "session-files", { input: bad }).status).toBe(2);
    }

    const decoy = join(sb.root, "decoy-sub"); mkdirSync(decoy);
    rmSync(join(sh, "brain/ch-2/.system_generated/subagents"), { recursive: true, force: true });
    symlinkSync(decoy, join(sh, "brain/ch-2/.system_generated/subagents"));
    expect(sb.runCmd(M, "session-files", { input: "root-1 ch-1/ch-2\n" }).status).toBe(4);
  }));

  it("reports session-log input count for user steps strictly between since and latest step", () => withSb((sb) => {
    const sid = "sess-inp", sh = join(sb.profileDir, "antigravity-acp");
    mkdirSync(join(sh, "conversations"), { recursive: true });
    sb.createSqliteDb(
      join(sh, `conversations/${sid}.db`),
      "CREATE TABLE steps (idx INTEGER, step_type INTEGER, status INTEGER, step_payload BLOB); INSERT INTO steps VALUES (1, 14, 3, NULL), (2, 15, 3, NULL), (3, 14, 3, NULL), (4, 15, 3, NULL);",
    );
    const parseRow = (input) => JSON.parse(sb.runCmd(M, "session-log", { input }).stdout.trim().split("\n").slice(1).join("\n"))[0];
    expect(parseRow(`${sid} 0 0\n`)).toEqual({ max: 4, type: 15, status: 3, payload: null, reached: 1, input: 2, completed: 1 });
    expect(parseRow(`${sid} 2 2\n`)).toEqual({ max: 4, type: 15, status: 3, payload: null, reached: 1, input: 1, completed: 1 });
    expect(parseRow(`${sid} 3 3\n`)).toEqual({ max: 4, type: 15, status: 3, payload: null, reached: 1, input: 0, completed: 1 });
    expect(parseRow(`${sid} 4 4\n`)).toEqual({ max: 4, type: null, status: null, payload: null, reached: 0, input: 0, completed: 0 });
  }));

  it("preserves custom user symlinks in profile while pruning dangling Buzz-managed links", () => withSb((sb) => {
    const geminiDir = join(sb.home, ".gemini");
    const geminiAgents = join(geminiDir, "AGENTS.md");
    const geminiRules = join(geminiDir, "config/rules");
    const customAgents = join(sb.root, "custom-agents.md");
    const customRules = join(sb.root, "custom-rules");
    mkdirSync(geminiRules, { recursive: true });
    mkdirSync(customRules, { recursive: true });
    writeFileSync(geminiAgents, "gemini agents\n");
    writeFileSync(customAgents, "custom agents\n");
    writeFileSync(join(customRules, "local.md"), "custom rule\n");

    const dstAgents = join(sb.profileDir, "AGENTS.md");
    const dstGemini = join(sb.profileDir, "GEMINI.md");
    const dstRules = join(sb.profileDir, "config/rules");
    const dstCfgGemini = join(sb.profileDir, "config/GEMINI.md");
    mkdirSync(join(sb.profileDir, "config"), { recursive: true });
    symlinkSync(customAgents, dstAgents);
    symlinkSync(customRules, dstRules);
    symlinkSync(join(sb.root, "missing-custom.md"), dstGemini);
    symlinkSync(join(geminiDir, "config/GEMINI.md"), dstCfgGemini);

    expect(sb.runCmd(M, "profile", { input: '{"auth":{"type":"gemini-api-key"}}\n' }).status).toBe(0);
    expect([readlinkSync(dstAgents), readlinkSync(dstRules), readlinkSync(dstGemini)]).toEqual([customAgents, customRules, join(sb.root, "missing-custom.md")]);
    expect(() => lstatSync(dstCfgGemini)).toThrow();

    rmSync(geminiAgents, { force: true });
    rmSync(geminiRules, { recursive: true, force: true });
    expect(sb.runCmd(M, "profile", { input: '{"auth":{"type":"gemini-api-key"}}\n' }).status).toBe(0);
    expect([readlinkSync(dstAgents), readlinkSync(dstRules), readlinkSync(dstGemini)]).toEqual([customAgents, customRules, join(sb.root, "missing-custom.md")]);
  }));

  it("resets install curl stall counter on resume progress and backs off only on zero-progress stalls", () => withSb((sb) => {
    const src = join(sb.root, "pkg"); mkdirSync(src, { recursive: true });
    writeFileSync(join(src, "antigravity"), "#!/bin/sh\necho ok\n"); chmodSync(join(src, "antigravity"), 0o755);
    const tgz = sb.createTarball(src, "antigravity"), sha = createHash("sha512").update(readFileSync(tgz)).digest("hex");
    const attLog = join(sb.root, "att"), sleepLog = join(sb.root, "sleep");

    sb.writeBin("df", 'echo "H"; echo "/dev/d 99 1 5000000 1% /"');
    sb.writeBin("sleep", `echo "$1" >> "${sleepLog}"`);
    sb.writeBin("curl", `o=""; c=0; while [ $# -gt 0 ]; do case $1 in -o) o="$2"; shift 2;; -C) [ "\${2-}" = - ] && c=1; shift 2;; *) shift;; esac; done; echo "$c" >> "${attLog}"; n=$(($(wc -l < "${attLog}"))); if [ "$n" -le 5 ]; then dd if="${tgz}" of="$o" bs=8 count="$n" 2>/dev/null; exit 28; fi; cp "${tgz}" "$o"`);

    const ok = sb.runProc(M, "install", ["stage", URL, sha]);
    expect([ok.status, readFileSync(attLog, "utf8").trim(), existsSync(sleepLog)]).toEqual([0, "0\n1\n1\n1\n1\n1", false]);

    writeFileSync(attLog, "");
    sb.writeBin("curl", `echo x >> "${attLog}"; exit 28`);
    const stalled = sb.runProc(M, "install", ["stage", URL, sha]);
    expect([stalled.status, readFileSync(attLog, "utf8").trim().split("\n").length, readFileSync(sleepLog, "utf8").trim()]).toEqual([1, 4, "1\n3\n7"]);
  }));

  it("collects crash-log DF and up to 4 recent acp logs while rejecting symlinks & traversal", () => withSb((sb) => {
    const slot = "31313131-3131-4313-8313-313131313131", slotDir = join(sb.profileDir, "sessions", slot);
    const convDir = join(slotDir, "conversations"), logDir = join(slotDir, "log");
    mkdirSync(convDir, { recursive: true }); mkdirSync(logDir, { recursive: true });
    const dfArg = join(sb.root, "df-arg");
    sb.writeBin("df", `printf '%s\\n' "$2" > "${dfArg}"; echo "Filesystem 1024-blocks Used Available Capacity Mounted on"; echo "/Volumes/Macintosh HD 10000 9500 500 95% /System/Volumes/Data"`);
    const now = Date.now();
    for (let i = 1; i <= 5; i++) {
      const f = join(logDir, `acp-${i}.log`), t = new Date(now - (6 - i) * 10_000);
      writeFileSync(f, i === 5 ? `HEAD-5\n${"A".repeat(20_000)}TAIL-5\n` : i === 4 ? `HEAD-4\n${"B".repeat(5000)}LOG-4\n` : `LOG-${i}\n`);
      utimesSync(f, t, t);
    }
    const oldLog = join(logDir, "acp-old.log"), oldT = new Date(now - 10 * 60_000);
    writeFileSync(oldLog, "OLD-LOG\n"); utimesSync(oldLog, oldT, oldT);
    const ext = join(sb.root, "ext.log"); writeFileSync(ext, "EXT-LINK\n");
    symlinkSync(ext, join(logDir, "acp-link.log"));

    const res = sb.runCmd(M, "setup-folder", { input: `crash-log\nsessions/${slot}\n` });
    expect([
      res.status,
      readFileSync(dfArg, "utf8").trim(),
      res.stdout.startsWith("DF 500\nLOG\n"),
      res.stdout.includes("TAIL-5"),
      res.stdout.includes("HEAD-5"),
      res.stdout.includes("HEAD-4"),
      res.stdout.includes("LOG-4"),
      res.stdout.includes("LOG-3"),
      res.stdout.includes("LOG-2"),
      res.stdout.includes("LOG-1"),
      res.stdout.includes("OLD-LOG"),
      res.stdout.includes("EXT-LINK"),
      res.stdout.indexOf("LOG-2") < res.stdout.indexOf("LOG-3"),
      res.stdout.indexOf("LOG-3") < res.stdout.indexOf("LOG-4"),
      res.stdout.indexOf("LOG-4") < res.stdout.indexOf("TAIL-5"),
      Buffer.byteLength(res.stdout, "utf8") > 16_384,
      Buffer.byteLength(res.stdout, "utf8") < 23_000,
    ]).toEqual([0, convDir, true, true, false, true, true, true, true, false, false, false, true, true, true, true, true]);

    const hSlot = "32323232-3232-4323-8323-323232323232", hDir = join(`${sb.profileDir}-helper`, "disposable", hSlot, "log");
    mkdirSync(hDir, { recursive: true });
    writeFileSync(join(hDir, "acp-h.log"), "HELPER-LOG\n");
    const hRes = sb.runCmd(M, "setup-folder", { input: `crash-log\nhelper/disposable/${hSlot}\n` });
    expect([hRes.status, hRes.stdout.includes("DF 500\nLOG\n"), hRes.stdout.includes("HELPER-LOG")]).toEqual([0, true, true]);

    rmSync(logDir, { recursive: true, force: true });
    symlinkSync(join(sb.root, "decoy-log"), logDir);
    expect(sb.runCmd(M, "setup-folder", { input: `crash-log\nsessions/${slot}\n` }).status).toBe(4);
    for (const bad of ["crash-log\n../bad\n", "crash-log\nsessions/not-a-uuid\n", "crash-log\nhelper/other\n"]) {
      expect(sb.runCmd(M, "setup-folder", { input: bad }).status).toBe(2);
    }
  }));

  it("sweeps stale oversized tasks/task-*.log files in shared and session slots without touching symlinks or steps", () => withSb((sb) => {
    const shTasks = join(sb.profileDir, "antigravity-acp/brain/s1/.system_generated/tasks");
    const shSteps = join(sb.profileDir, "antigravity-acp/brain/s1/.system_generated/steps");
    mkdirSync(shTasks, { recursive: true }); mkdirSync(shSteps, { recursive: true });
    const oldT = new Date(Date.now() - 25 * 3600 * 1000);
    const mk = (p, size, t) => { writeFileSync(p, ""); if (size) truncateSync(p, size); if (t) utimesSync(p, t, t); };
    const staleBig = join(shTasks, "task-stale-big.log");
    const recentBig = join(shTasks, "task-recent-big.log");
    const staleSmall = join(shTasks, "task-stale-small.log");
    const extTarget = join(sb.root, "ext-big.log");
    const symLog = join(shTasks, "task-link.log");
    const stepBig = join(shSteps, "task-step.log");
    mk(staleBig, 10_485_761, oldT);
    mk(recentBig, 10_485_761, null);
    mk(staleSmall, 100, oldT);
    mk(extTarget, 10_485_761, oldT);
    symlinkSync(extTarget, symLog);
    mk(stepBig, 10_485_761, oldT);

    expect(sb.runCmd(M, "setup-folder", { input: "sweep\n" }).status).toBe(0);
    expect([
      existsSync(staleBig),
      existsSync(recentBig),
      existsSync(staleSmall),
      lstatSync(symLog).isSymbolicLink(),
      existsSync(extTarget),
      existsSync(stepBig),
    ]).toEqual([false, true, true, true, true, true]);

    const slot = "33333333-3333-4333-8333-333333333333";
    const slotTasks = join(sb.profileDir, `sessions/${slot}/brain/s2/.system_generated/tasks`);
    mkdirSync(slotTasks, { recursive: true });
    const slotStale = join(slotTasks, "task-slot-stale.log");
    mk(slotStale, 10_485_761, oldT);
    expect(sb.runCmd(M, "setup-folder", { input: "sweep\n" }).status).toBe(0);
    expect(existsSync(slotStale)).toBe(false);
  }));

  it("supports session-files ~ transcript-only mode and fast/fallback directory listing parity", () => withSb((sb) => {
    const sh = join(sb.profileDir, "antigravity-acp");
    const sid = "sess-tr", wid = "55555555-5555-4555-8555-555555555555";
    for (const p of [`brain/${sid}/.system_generated/messages`, `brain/${sid}/.system_generated/subagents`, `brain/${sid}/.system_generated/swarm`, `brain/${sid}/.system_generated/logs`, `brain/${wid}/.system_generated/messages`, `brain/${wid}/.system_generated/logs`]) mkdirSync(join(sh, p), { recursive: true });
    writeFileSync(join(sh, `brain/${sid}/.system_generated/subagents/${wid}.json`), `{"conversationId":"${wid}"}`);
    writeFileSync(join(sh, `brain/${sid}/.system_generated/swarm/members.json`), '{"members":{}}');
    writeFileSync(join(sh, `brain/${sid}/.system_generated/messages/read.json`), "{}");
    writeFileSync(join(sh, `brain/${sid}/.system_generated/messages/-dash.json`), '{"d":1}');
    symlinkSync(join(sb.root, "nowhere"), join(sh, `brain/${sid}/.system_generated/messages/link.json`));
    writeFileSync(join(sh, `brain/${sid}/.system_generated/logs/transcript.jsonl`), '{"step_index":1,"type":"PLANNER_RESPONSE","content":"root-tr"}\n');
    writeFileSync(join(sh, `brain/${wid}/.system_generated/messages/m1.json`), '{"m":1}');
    writeFileSync(join(sh, `brain/${wid}/.system_generated/logs/transcript.jsonl`), '{"step_index":2,"type":"PLANNER_RESPONSE","content":"child-tr"}\n');

    const rootOnly = sb.runCmd(M, "session-files", { input: `${sid} ~\n` });
    expect([rootOnly.status, rootOnly.stdout.includes("root-tr"), rootOnly.stdout.includes("FM "), rootOnly.stdout.includes("FS "), rootOnly.stdout.includes("members.json")]).toEqual([0, true, false, false, false]);
    const childOnly = sb.runCmd(M, "session-files", { input: `${sid} ~${wid}\n` });
    expect([childOnly.status, childOnly.stdout.includes("child-tr"), childOnly.stdout.includes("FM "), childOnly.stdout.includes("FS ")]).toEqual([0, true, false, false]);
    const strangerOnly = sb.runCmd(M, "session-files", { input: `${sid} ~stranger\n` });
    expect([strangerOnly.status, strangerOnly.stdout.trim()]).toEqual([0, `R ${sh}`]);
    expect(sb.runCmd(M, "session-files", { input: `${sid} ~${wid}/other\n` }).status).toBe(2);

    const small = sb.runCmd(M, "session-files", { input: `${sid}\n` });
    expect([
      small.status,
      /FM \d+ \S+ -dash\.json/.test(small.stdout),
      /F \d+ \S+ brain\/sess-tr\/\.system_generated\/messages\/read\.json/.test(small.stdout),
      small.stdout.includes("link.json"),
    ]).toEqual([0, true, true, false]);

    for (let i = 0; i < 132; i++) writeFileSync(join(sh, `brain/${sid}/.system_generated/messages/m${String(i).padStart(3, "0")}.json`), "{}");
    const big = sb.runCmd(M, "session-files", { input: `${sid}\n` });
    expect([
      big.status,
      (big.stdout.match(/^FM /gm) ?? []).length,
      /F \d+ \S+ brain\/sess-tr\/\.system_generated\/messages\/read\.json/.test(big.stdout),
    ]).toEqual([0, 133, true]);
  }));

  it("runs session-log in 1 query on modern schema, falls back for legacy/nosteps, and propagates sqlite3 errors", () => withSb((sb) => {
    const sh = join(sb.profileDir, "antigravity-acp");
    mkdirSync(join(sh, "conversations"), { recursive: true });
    sb.createSqliteDb(join(sh, "conversations/mod.db"), "CREATE TABLE steps (idx INTEGER, step_type INTEGER, status INTEGER, step_payload BLOB); INSERT INTO steps VALUES (1, 15, 3, NULL);");
    sb.createSqliteDb(join(sh, "conversations/leg.db"), "CREATE TABLE steps (idx INTEGER, step_type INTEGER, step_payload BLOB); INSERT INTO steps VALUES (1, 15, NULL), (2, 17, X'4142');");
    sb.createSqliteDb(join(sh, "conversations/empty.db"), "CREATE TABLE meta (k TEXT);");

    const calls = join(sb.root, "sql-calls");
    const sqlBin = join(sb.binDir, "sqlite3");
    const orig = existsSync(sqlBin) ? readFileSync(sqlBin, "utf8") : null;
    if (orig !== null) {
      const base = join(sb.binDir, "sqlite3-base");
      writeFileSync(base, orig, "utf8");
      chmodSync(base, 0o755);
      sb.writeBin("sqlite3", `echo 1 >> "${calls}"; exec "${base}" "$@"`);
    } else {
      sb.writeBin("sqlite3", `echo 1 >> "${calls}"; PATH="\${PATH#${sb.binDir}:}" exec sqlite3 "$@"`);
    }
    const mod = sb.runCmd(M, "session-log", { input: "mod 0 0\n" });
    expect([mod.status, readFileSync(calls, "utf8").trim().split("\n").length, JSON.parse(mod.stdout.trim().split("\n").slice(1).join("\n"))[0]]).toEqual([
      0, 1, { max: 1, type: 15, status: 3, payload: null, reached: 1, input: 0, completed: 1 },
    ]);
    if (orig !== null) {
      writeFileSync(sqlBin, orig, "utf8");
      chmodSync(sqlBin, 0o755);
    } else {
      unlinkSync(sqlBin);
    }

    const leg = sb.runCmd(M, "session-log", { input: "leg 0 0\n" });
    expect([leg.status, JSON.parse(leg.stdout.trim().split("\n").slice(1).join("\n"))[0]]).toEqual([
      0, { max: 2, type: 17, status: null, payload: "4142", reached: 1, input: 0, completed: null },
    ]);
    const empty = sb.runCmd(M, "session-log", { input: "empty 0 0\n" });
    expect([empty.status, empty.stdout.trim().split("\n")[1]]).toEqual([0, "nosteps"]);

    sb.writeBin("sqlite3", "echo 'Error: database is locked' >&2; exit 5");
    expect(sb.runCmd(M, "session-log", { input: "mod 0 0\n" }).status).toBe(5);
  }));

  it("restores private modes on reused profile paths and rejects NUL bytes in hooks.json", () => withSb((sb) => {
    const slot = "44444444-4444-4444-8444-444444444444";
    const input = `{"auth":"x"}\nopen sessions/${slot}\n`;
    expect(sb.runCmd(M, "profile", { input }).status).toBe(0);

    const p = sb.profileDir;
    const a = join(p, "antigravity-acp");
    const cfg = join(p, "config");
    const sessDir = join(p, "sessions");
    const q = join(sessDir, slot);
    const hs = join(cfg, "buzz-hook.sh");
    const hf = join(cfg, "hooks.json");
    const s1 = join(a, "settings.json");
    const s2 = join(q, "settings.json");

    for (const d of [p, a, cfg, sessDir, q, hs]) chmodSync(d, 0o775);
    for (const f of [hf, s1, s2]) chmodSync(f, 0o664);
    expect(sb.runCmd(M, "profile", { input }).status).toBe(0);
    const mode = (f) => statSync(f).mode & 0o777;
    expect([mode(p), mode(a), mode(cfg), mode(sessDir), mode(q), mode(hs)]).toEqual([0o700, 0o700, 0o700, 0o700, 0o700, 0o700]);
    expect([mode(hf), mode(s1), mode(s2)]).toEqual([0o600, 0o600, 0o600]);

    chmodSync(hs, 0o600);
    expect(sb.runCmd(M, "profile", { input }).status).toBe(0);
    expect(mode(hs)).toBe(0o700);

    const cleanSettings = readFileSync(s1);
    writeFileSync(s1, Buffer.concat([cleanSettings.subarray(0, -1), Buffer.from([0, 10])]));
    expect(sb.runCmd(M, "profile", { input }).status).toBe(0);
    expect([readFileSync(s1).equals(cleanSettings), mode(s1)]).toEqual([true, 0o600]);

    const cleanHooks = readFileSync(hf);
    writeFileSync(hf, Buffer.concat([cleanHooks, Buffer.from([0])]));
    expect(sb.runCmd(M, "profile", { input }).status).toBe(4);

    writeFileSync(hf, Buffer.from(cleanHooks.toString("latin1").replace("buzz-hooks", "buzz-\0hooks"), "latin1"));
    expect(sb.runCmd(M, "profile", { input }).status).toBe(4);

    writeFileSync(hf, cleanHooks);
    expect(sb.runCmd(M, "profile", { input }).status).toBe(0);
  }));
});

describe("manifest shell scripts: XDG_STATE_HOME, C.UTF-8 & musl release", () => {
  let xdg;
  let locale;
  let release;

  beforeAll(() => {
    withSb((sb) => {
      const relEnv = { XDG_STATE_HOME: "relative/state", LANG: "C.UTF-8", LC_CTYPE: "", LC_ALL: "" };
      const profRel = sb.runCmd(M, "profile", { input: '{"auth":{"type":"gemini-api-key"}}\n', env: relEnv });
      const profDot = sb.runCmd(M, "profile", { input: '{"auth":{"type":"gemini-api-key"}}\n', env: { ...relEnv, XDG_STATE_HOME: "./dot-state" } });
      const profEmpty = sb.runCmd(M, "profile", { input: '{"auth":{"type":"gemini-api-key"}}\n', env: { ...relEnv, XDG_STATE_HOME: "" } });
      const customXdg = join(sb.root, "custom-xdg");
      const profAbs = sb.runCmd(M, "profile", { input: '{"auth":{"type":"gemini-api-key"}}\n', env: { ...relEnv, XDG_STATE_HOME: customXdg } });
      const profileRelExists = existsSync(join(sb.root, "relative"));
      const profileDotExists = existsSync(join(sb.root, "dot-state"));

      const shared = join(sb.profileDir, "antigravity-acp");
      const sid = "sess-xdg";
      mkdirSync(join(shared, "conversations"), { recursive: true });
      mkdirSync(join(shared, "mcp"), { recursive: true });
      mkdirSync(join(shared, `brain/${sid}/.system_generated/logs`), { recursive: true });
      sb.createSqliteDb(join(shared, `conversations/${sid}.db`), "CREATE TABLE steps (idx INTEGER, step_type INTEGER, step_format INTEGER, status INTEGER, step_payload BLOB); INSERT INTO steps VALUES (1, 15, 0, 3, NULL);");
      writeFileSync(join(shared, "mcp/probe"), "ok");

      const sf = sb.runCmd(M, "setup-folder", { input: `children\n${sid}\n`, env: relEnv });
      const ac = sb.runCmd(M, "agy-check", { input: "mcp\n1000\nprobe\n", env: relEnv });
      const sl = sb.runCmd(M, "session-log", { input: `${sid} 0 0\n`, env: relEnv });
      const sfl = sb.runCmd(M, "session-files", { input: `${sid}\n`, env: relEnv });
      xdg = {
        profileDir: sb.profileDir,
        customProfile: join(customXdg, "buzz-antigravity"),
        shared,
        profRel,
        profDot,
        profEmpty,
        profAbs,
        profileRelExists,
        profileDotExists,
        sf,
        ac,
        sl,
        sfl,
        afterRelExists: existsSync(join(sb.root, "relative")),
      };
    });

    withSb((sb) => {
      sb.writeBin("uname", 'case $1 in -s) echo Linux;; -m) echo x86_64;; esac');
      const baseEnv = { SSL_CERT_FILE: "/dev/null", LANG: "", LC_CTYPE: "", LC_ALL: "", HTTPS_PROXY: "http://proxy.internal:8080", NO_PROXY: "corp.local" };
      const hasHostCUtf8 = existsSync("/usr/lib/locale/C.UTF-8/LC_CTYPE") || existsSync("/usr/lib/locale/C.utf8/LC_CTYPE");
      const hostRun = sb.runCmd(M, "profile", { input: '{"auth":{"type":"gemini-api-key"}}\n', env: baseEnv });
      const fakeLocaleRoot = join(sb.root, "locale");
      const rewritten = {
        ...M,
        host: {
          ...M.host,
          commands: M.host.commands.map((c) => c.id !== "profile" ? c : { ...c, args: c.args.map((a) => a.replaceAll("/usr/lib/locale", fakeLocaleRoot)) }),
        },
      };
      const absent = sb.runCmd(rewritten, "profile", { input: '{"auth":{"type":"gemini-api-key"}}\n', env: baseEnv });
      mkdirSync(join(fakeLocaleRoot, "C.UTF-8"), { recursive: true });
      writeFileSync(join(fakeLocaleRoot, "C.UTF-8/LC_CTYPE"), "ok");
      const upper = sb.runCmd(rewritten, "profile", { input: '{"auth":{"type":"gemini-api-key"}}\n', env: baseEnv });
      rmSync(join(fakeLocaleRoot, "C.UTF-8"), { recursive: true, force: true });
      mkdirSync(join(fakeLocaleRoot, "C.utf8"), { recursive: true });
      writeFileSync(join(fakeLocaleRoot, "C.utf8/LC_CTYPE"), "ok");
      const lower = sb.runCmd(rewritten, "profile", { input: '{"auth":{"type":"gemini-api-key"}}\n', env: baseEnv });
      const explicit = sb.runCmd(rewritten, "profile", { input: '{"auth":{"type":"gemini-api-key"}}\n', env: { ...baseEnv, LANG: "en_GB.UTF-8" } });
      locale = { profileDir: sb.profileDir, hasHostCUtf8, hostRun, absent, upper, lower, explicit };
    });

    withSb((sb) => {
      const fakeLib = join(sb.root, "lib");
      const curlHit = join(sb.root, "curl-hit");
      mkdirSync(fakeLib, { recursive: true });
      sb.writeBin("curl", `echo "$*" > "${curlHit}"; echo '{"version":"1.6.4"}'`);
      sb.writeBin("uname", 'case $1 in -s) echo Linux;; -m) echo x86_64;; esac');
      const rewritten = {
        ...M,
        host: {
          ...M.host,
          commands: M.host.commands.map((c) => c.id !== "release" ? c : { ...c, args: c.args.map((a) => a.replaceAll("/lib/libc.musl-", `${fakeLib}/libc.musl-`)) }),
        },
      };
      const glibc = sb.runCmd(rewritten, "release");
      const glibcCurl = readFileSync(curlHit, "utf8");
      unlinkSync(curlHit);
      writeFileSync(join(fakeLib, "libc.musl-x86_64.so.1"), "");
      const muslX64 = sb.runCmd(rewritten, "release");
      const muslX64CurlHit = existsSync(curlHit);
      unlinkSync(join(fakeLib, "libc.musl-x86_64.so.1"));
      writeFileSync(join(fakeLib, "libc.musl-aarch64.so.1"), "");
      sb.writeBin("uname", 'case $1 in -s) echo Linux;; -m) echo aarch64;; esac');
      const muslArm = sb.runCmd(rewritten, "release");
      const muslArmCurlHit = existsSync(curlHit);
      sb.writeBin("uname", 'case $1 in -s) echo Darwin;; -m) echo arm64;; esac');
      const darwin = sb.runCmd(rewritten, "release");
      const darwinCurl = readFileSync(curlHit, "utf8");
      release = { glibc, glibcCurl, muslX64, muslX64CurlHit, muslArm, muslArmCurlHit, darwin, darwinCurl };
    });
  });

  it("ignores relative or empty XDG_STATE_HOME across all five shell commands and honors absolute paths", () => {
    expect([
      xdg.profRel.status, xdg.profRel.stdout.split("\n")[0],
      xdg.profDot.status, xdg.profDot.stdout.split("\n")[0],
      xdg.profEmpty.status, xdg.profEmpty.stdout.split("\n")[0],
      xdg.profAbs.status, xdg.profAbs.stdout.split("\n")[0],
      xdg.profileRelExists,
      xdg.profileDotExists,
    ]).toEqual([
      0, xdg.profileDir,
      0, xdg.profileDir,
      0, xdg.profileDir,
      0, xdg.customProfile,
      false,
      false,
    ]);
    expect([
      xdg.sf.status, xdg.sf.stdout.trim(),
      xdg.ac.status,
      xdg.sl.status, JSON.parse(xdg.sl.stdout.trim().split("\n").slice(1).join("\n"))[0].max,
      xdg.sfl.status, xdg.sfl.stdout.split("\n")[0],
      xdg.afterRelExists,
    ]).toEqual([
      0, "shared",
      0,
      0, 1,
      0, `R ${xdg.shared}`,
      false,
    ]);
  });

  it("falls back to C.UTF-8 on Linux in profile when locale vars are unset and C.UTF-8/C.utf8 exists", () => {
    expect([locale.hostRun.status, locale.hostRun.stdout.split("\n")]).toEqual([
      0, locale.hasHostCUtf8 ? [locale.profileDir, "", "C.UTF-8"] : [locale.profileDir, ""],
    ]);
    expect([
      locale.absent.status, locale.absent.stdout.split("\n"),
      locale.upper.status, locale.upper.stdout.split("\n"),
      locale.lower.status, locale.lower.stdout.split("\n"),
      locale.explicit.status, locale.explicit.stdout.split("\n"),
    ]).toEqual([
      0, [locale.profileDir, ""],
      0, [locale.profileDir, "", "C.UTF-8"],
      0, [locale.profileDir, "", "C.UTF-8"],
      0, [locale.profileDir, ""],
    ]);
  });

  it("emits musl sentinel and skips curl on musl Linux in release while fetching glibc manifests normally", () => {
    expect([release.glibc.status, release.glibc.stdout, release.glibcCurl.includes("/manifests/linux_amd64.json")]).toEqual([0, 'linux_amd64\n{"version":"1.6.4"}\n', true]);
    expect([release.muslX64.status, release.muslX64.stdout, release.muslX64CurlHit]).toEqual([0, "musl\n", false]);
    expect([release.muslArm.status, release.muslArm.stdout, release.muslArmCurlHit]).toEqual([0, "musl\n", false]);
    expect([release.darwin.status, release.darwin.stdout, release.darwinCurl.includes("/manifests/darwin_arm64.json")]).toEqual([0, 'darwin_arm64\n{"version":"1.6.4"}\n', true]);
  });
});
