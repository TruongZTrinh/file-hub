import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import readline from "node:readline";
import { generate } from "selfsigned";
import { TransferService } from "../dist/main/transfer.js";
import { strict as assert } from "node:assert";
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
  await desktop.connect(`127.0.0.1:${j.device.port}`);
  await desktop.pair(j.device.fingerprint);
  const jp = (await call("state")).pairs[0],
    dp = desktop.state().pairs[0];
  assert.equal(jp.code, dp.code);
  await call("confirm", { id: jp.id, accept: true });
  await desktop.confirmPair(dp.id, true);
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
        windowsToJavaMultipleFiles: true,
        javaToWindowsFile: true,
        javaToWindowsText: true,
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
