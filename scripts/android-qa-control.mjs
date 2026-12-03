// Local emulator fixture controller. Never packaged with File Hub.
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { TransferService } from "../dist/main/transfer.js";
const previous = process.argv.includes("--resume")
  ? JSON.parse(
      await fs.readFile(".test-runtime/android-qa-control.json", "utf8"),
    )
  : null;
const root =
  previous?.root ?? path.resolve(".test-tmp", `android-emulator-${Date.now()}`);
await fs.mkdir(root, { recursive: true });
const receive = path.join(root, "received");
await fs.mkdir(receive, { recursive: true });
const source = path.join(root, "windows-to-android.bin");
await fs.writeFile(source, Buffer.alloc(1024 * 1024 + 37, 73));
const service = new TransferService({
  directory: path.join(root, "identity"),
  name: "Windows QA endpoint",
  seal: (t) => Buffer.from(t),
  unseal: (b) => b.toString(),
  discovery: false,
});
await service.init();
await service.setDestination(receive);
await service.enable(true);
service.server.on("tlsClientError", (e) =>
  console.error("TLS fixture:", e.message),
);
service.server.on("request", (r) =>
  console.error("Fixture request:", r.method, r.url),
);
const token = randomBytes(32).toString("hex");
const server = http.createServer((req, res) => {
  void (async () => {
    if (req.headers.authorization !== `Bearer ${token}`) {
      res.writeHead(403);
      res.end();
      return;
    }
    let text = "";
    for await (const c of req) {
      text += c;
      if (text.length > 8192) throw Error("Too large");
    }
    const input = text ? JSON.parse(text) : {};
    let result;
    if (req.url === "/state") result = service.state();
    else if (req.url === "/confirm") {
      const p = service.state().pairs[0];
      if (!p || input.code !== p.code)
        throw Error("Compare the actual Android pairing code first.");
      await service.confirmPair(p.id, true);
      result = { confirmed: true };
    } else if (req.url === "/connect") {
      await service.connect(input.text);
      result = { connected: true };
    } else if (req.url === "/cancel") {
      for (const j of service.state().jobs)
        if (["waiting", "ready", "transferring"].includes(j.status))
          await service.cancel(j.id);
      result = { cancelled: true };
    } else if (req.url === "/forget") {
      for (const peer of service.state().peers)
        await service.forget(peer.fingerprint);
      result = { forgotten: true };
    } else if (req.url === "/send") {
      const peer = service.state().peers[0];
      let selected = source;
      if (input.text) {
        if (!/^[a-z0-9-]{1,60}$/.test(input.text))
          throw Error("Invalid fixture tag");
        selected = path.join(root, "windows-" + input.text + ".bin");
        await fs.writeFile(selected, await fs.readFile(source), { flag: "wx" });
      }
      result = { id: await service.sendFiles(peer.fingerprint, [selected]) };
    } else if (req.url === "/text") {
      const peer = service.state().peers[0];
      result = {
        id: await service.sendText(
          peer.fingerprint,
          input.text ?? "https://example.test/windows",
        ),
      };
    } else if (req.url === "/approve") {
      const j = service
        .state()
        .jobs.find((j) => j.direction === "in" && j.status === "waiting");
      if (!j) throw Error("No request");
      await service.approve(j.id, input.accept !== false);
      result = { approved: true };
    } else if (req.url === "/stop") {
      await service.stop();
      server.close();
      result = { stopped: true };
    } else throw Error("Unknown fixture command");
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(result));
  })().catch((e) => {
    res.writeHead(400);
    res.end(JSON.stringify({ error: e.message }));
  });
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const data = {
  port: server.address().port,
  token,
  root,
  receive,
  source,
  device: service.state().device,
};
await fs.mkdir(".test-runtime", { recursive: true });
await fs.writeFile(
  ".test-runtime/android-qa-control.json",
  JSON.stringify(data, null, 2),
);
console.log(
  JSON.stringify({
    ...data,
    token: "[stored only in ignored fixture metadata]",
  }),
);
