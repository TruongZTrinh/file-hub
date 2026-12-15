import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import readline from "node:readline";
import { generate } from "selfsigned";
import { TransferService } from "../dist/main/transfer.js";
import { createPairingQr } from "../dist/main/pairing-qr.js";
import { strict as assert } from "node:assert";
import { randomUUID } from "node:crypto";
const root = process.cwd(),
  run = path.join(root, ".test-tmp", `java-interop-${Date.now()}`);
await fs.mkdir(run, { recursive: true });
const javaHome = process.env.JAVA_HOME;
if (!javaHome) throw Error("Set JAVA_HOME.");
const jar = process.env.FILE_HUB_JSON_TEST_JAR;
if (!jar)
  throw Error(
    "Set FILE_HUB_JSON_TEST_JAR to a local org.json test runtime. Android uses its platform JSON implementation.",
  );
const classes = path.join(run, "classes");
await fs.mkdir(classes);
const compile = spawnSync(
  path.join(javaHome, "bin/javac.exe"),
  [
    "-cp",
    jar,
    "-d",
    classes,
    "android/app/src/main/java/com/personal/filehub/TransferEngine.java",
    "android/app/src/main/java/com/personal/filehub/PairingQr.java",
    "android/app/src/main/java/com/personal/filehub/FolderWatcher.java",
    "tests/java/InteropHarness.java",
  ],
  { cwd: root, encoding: "utf8" },
);
if (compile.status !== 0) throw Error(compile.stderr);
console.log("Compiled the actual Android protocol engine for JVM interop.");
const keys = await generate(null, {
  keyType: "ec",
  curve: "P-256",
  algorithm: "sha256",
  extensions: [
    { name: "keyUsage", digitalSignature: true },
    { name: "extKeyUsage", serverAuth: true, clientAuth: true },
  ],
});
await fs.writeFile(path.join(run, "key.pem"), keys.private);
await fs.writeFile(path.join(run, "cert.pem"), keys.cert);
const java = spawn(
  path.join(javaHome, "bin/java.exe"),
  ["-cp", classes + path.delimiter + jar, "InteropHarness", run],
  { cwd: root, stdio: ["pipe", "pipe", "pipe"] },
);
const queue = [],
  messages = [];
let stderr = "";
java.stderr.on("data", (c) => {
  stderr += c;
});
readline.createInterface({ input: java.stdout }).on("line", (line) => {
  try {
    const msg = JSON.parse(line);
    if (queue.length) queue.shift().resolve(msg);
    else messages.push(msg);
  } catch (e) {
    console.error(line);
  }
});
function read() {
  if (messages.length) return Promise.resolve(messages.shift());
  return new Promise((resolve, reject) => {
    const waiter = {
      resolve: (msg) => {
        clearTimeout(timer);
        resolve(msg);
      },
    };
    const timer = setTimeout(() => {
      const i = queue.indexOf(waiter);
      if (i >= 0) queue.splice(i, 1);
      reject(Error("Java fixture timeout: " + stderr));
    }, 20000);
    queue.push(waiter);
  });
}
async function call(method, args = {}) {
  java.stdin.write(JSON.stringify({ method, ...args }) + "\n");
  const result = await read();
  if (result.error) throw Error(result.error);
  return result.result;
}
async function wait(fn, test) {
  const until = Date.now() + 20000;
  while (Date.now() < until) {
    const value = await fn();
    if (test(value)) return value;
    await new Promise((r) => setTimeout(r, 80));
  }
  throw Error("Interop state timeout. " + stderr);
}
const desktop = new TransferService({
  directory: path.join(run, "desktop"),
  name: "Windows endpoint",
  seal: (t) => Buffer.from(t),
  unseal: (b) => b.toString(),
  discovery: false,
  host: "127.0.0.1",
});
try {
  assert.equal((await read()).ready, true);
  await desktop.init();
  await desktop.enable(true);
  const j = await call("state");
  const qr = createPairingQr(
    `127.0.0.1:${desktop.state().device.port}`,
    desktop.state().device.fingerprint,
  );
  const contents = JSON.parse(qr.payload);
  for (const invalid of [
    "https://example.test/",
    qr.payload + "x",
    qr.payload + "x".repeat(512),
    JSON.stringify({ ...contents, protocol: "filehub-pair/2" }),
    JSON.stringify({ ...contents, address: "8.8.8.8:53375" }),
    JSON.stringify({ ...contents, address: "192.168.1.256:53375" }),
    JSON.stringify({ ...contents, address: "192.168.01.1:53375" }),
    JSON.stringify({ ...contents, address: "192.168.1.1:65536" }),
    JSON.stringify({ ...contents, expires: Date.now() - 1 }),
    JSON.stringify({ ...contents, expires: Date.now() + 600000 }),
    JSON.stringify({ ...contents, expires: "later" }),
    JSON.stringify({ ...contents, extra: "ignored?" }),
    JSON.stringify({ ...contents, fingerprint: "0".repeat(64) }),
  ])
    await assert.rejects(call("connectQr", { payload: invalid }));
  assert.equal((await call("state")).pairs.length, 0);
  assert.equal(desktop.state().pairs.length, 0);
  await call("connectQr", { payload: qr.payload });
  await assert.rejects(
    call("connectQr", { payload: qr.payload }),
    /existing pairing/,
  );
  assert.equal((await call("state")).peers.length, 0);
  assert.equal(desktop.state().peers.length, 0);
  const jp = (await call("state")).pairs[0],
    dp = desktop.state().pairs[0];
  assert.equal(jp.code, dp.code);
  await desktop.confirmPair(dp.id, true);
  assert.equal(desktop.state().peers.length, 0);
  await call("confirm", { id: jp.id, accept: true });
  await call("connectQr", { payload: qr.payload });
  assert.equal((await call("state")).pairs.length, 0);
  assert.equal((await call("state")).peers.length, 1);
  const a = path.join(run, "windows.bin"),
    z = path.join(run, "empty.txt");
  const bytes = Buffer.alloc(2 * 1024 * 1024 + 13, 41);
  await fs.writeFile(a, bytes);
  await fs.writeFile(z, "");
  const id = await desktop.sendFiles(j.device.fingerprint, [a, z]);
  const inbound = await wait(
    () => call("state"),
    (s) => s.jobs.length && s.jobs[0].direction === "in",
  );
  assert.deepEqual(await fs.readdir(path.join(run, "received")), []);
  await call("approve", { id: inbound.jobs[0].id, accept: true });
  const d = await wait(
    () => desktop.state(),
    (s) =>
      s.jobs.find((x) => x.id === id)?.status === "complete" ||
      s.jobs.find((x) => x.id === id)?.status === "error",
  );
  assert.equal(
    d.jobs.find((x) => x.id === id).status,
    "complete",
    JSON.stringify(d.jobs),
  );
  assert.deepEqual(
    await fs.readFile(path.join(run, "received", "windows.bin")),
    bytes,
  );
  assert.equal(
    (await fs.stat(path.join(run, "received", "empty.txt"))).size,
    0,
  );
  const receive = path.join(run, "desktop-receive");
  await fs.mkdir(receive);
  await desktop.setDestination(receive);
  const fromJava = path.join(run, "android-document.bin");
  const reverse = Buffer.alloc(103219, 87);
  await fs.writeFile(fromJava, reverse);
  const jid = (
    await call("files", {
      fingerprint: desktop.state().device.fingerprint,
      files: [fromJava],
    })
  ).job;
  const back = await wait(
    () => desktop.state(),
    (s) => s.jobs[0]?.direction === "in",
  );
  await desktop.approve(back.jobs[0].id, true);
  const done = await wait(
    () => call("state"),
    (s) =>
      ["complete", "error"].includes(s.jobs.find((x) => x.id === jid)?.status),
  );
  assert.equal(
    done.jobs.find((x) => x.id === jid).status,
    "complete",
    JSON.stringify(done.jobs),
  );
  assert.deepEqual(
    await fs.readFile(path.join(receive, "android-document.bin")),
    reverse,
  );
  await desktop.setAutoReceive(j.device.fingerprint, true);
  const watched = path.join(run, "screenshot.png");
  const screenshot = Buffer.alloc(8197, 73);
  await fs.writeFile(watched, screenshot);
  const watchId = randomUUID();
  const sendWatched = () =>
    call("watchFile", {
      fingerprint: desktop.state().device.fingerprint,
      file: watched,
      watchId,
    });
  const automatic = (await sendWatched()).job;
  await wait(
    () => call("state"),
    (s) => s.jobs.find((job) => job.id === automatic)?.status === "complete",
  );
  assert.deepEqual(
    await fs.readFile(path.join(receive, "screenshot.png")),
    screenshot,
  );
  const jobCount = desktop.state().jobs.length;
  const duplicate = (await sendWatched()).job;
  await wait(
    () => call("state"),
    (s) => s.jobs.find((job) => job.id === duplicate)?.status === "complete",
  );
  assert.equal(desktop.state().jobs.length, jobCount);
  await fs.writeFile(watched, Buffer.alloc(8197, 74));
  const changed = (await sendWatched()).job;
  const changedState = await wait(
    () => call("state"),
    (s) => s.jobs.find((job) => job.id === changed)?.status === "error",
  );
  assert.match(
    changedState.jobs.find((job) => job.id === changed).error,
    /differs/,
  );
  assert.deepEqual(
    await fs.readFile(path.join(receive, "screenshot.png")),
    screenshot,
  );
  await desktop.setAutoReceive(j.device.fingerprint, false);
  const tid = (
    await call("text", {
      fingerprint: desktop.state().device.fingerprint,
      text: "https://example.test/android",
    })
  ).job;
  const tx = await wait(
    () => desktop.state(),
    (s) => s.jobs[0]?.offer.text === "https://example.test/android",
  );
  await desktop.approve(tx.jobs[0].id, true);
  await wait(
    () => call("state"),
    (s) => s.jobs.find((x) => x.id === tid)?.status === "complete",
  );
  await fs.writeFile(
    "docs/java-interop-validation.json",
    JSON.stringify(
      {
        date: new Date().toISOString(),
        exactAndroidEngineSource: true,
        realTls: true,
        mutualPairingCode: true,
        qrPairing: true,
        invalidExpiredAndMismatchedQrRejected: true,
        repeatedScanDoesNotDuplicatePairing: true,
        windowsToJavaMultipleFiles: true,
        javaToWindowsFile: true,
        javaToWindowsText: true,
        watchedFileAutomaticApproval: true,
        watchedFileRepeatAcknowledgedWithoutCopy: true,
        watchedIdentityContentMismatchRejected: true,
        byteExact: true,
        zeroByteFile: true,
        deviceSafKeystoreNotTested: true,
        bytes: bytes.length + reverse.length,
      },
      null,
      2,
    ),
  );
  console.log(
    "Exact Android Java engine <-> Windows transport: mutual TLS pairing, bidirectional byte-exact file transfers, zero-byte file, text and receiver approval passed.",
  );
} finally {
  await desktop.stop();
  try {
    await call("stop");
  } catch {}
  java.kill();
}
