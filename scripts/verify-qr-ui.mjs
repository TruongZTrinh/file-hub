import { _electron as electron, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import fs from "node:fs/promises";
import path from "node:path";
import { spawnSync } from "node:child_process";

const root = process.cwd();
const fixture = path.join(root, ".test-tmp", `qr-ui-${Date.now()}`);
await fs.mkdir(fixture, { recursive: true });
const env = {
  ...process.env,
  FILE_HUB_TEST_DATA: path.join(root, ".test-runtime", `qr-ui-${Date.now()}`),
};
delete env.ELECTRON_RUN_AS_NODE;
const app = await electron.launch({
  args: [
    ".",
    "--disable-backgrounding-occluded-windows",
    "--disable-renderer-backgrounding",
  ],
  cwd: root,
  env,
});
const checks = [];
try {
  const page = await app.firstWindow();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await app.evaluate(({ BrowserWindow }) => {
    const window = BrowserWindow.getAllWindows()[0];
    window.show();
    window.focus();
  });
  await page
    .getByRole("button", { name: "Enable transfers", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Show pairing QR", exact: true }),
  ).toBeEnabled();
  await page
    .getByRole("button", { name: "Show pairing QR", exact: true })
    .click();
  const dialog = page.getByRole("dialog", { name: "Pair with your phone" });
  const image = dialog.getByRole("img");
  await expect(image).toBeVisible();
  const png = path.join(fixture, "pairing-qr.png");
  await fs.writeFile(
    png,
    Buffer.from((await image.getAttribute("src")).split(",")[1], "base64"),
  );
  if (
    !process.env.FILE_HUB_JSON_TEST_JAR ||
    !process.env.FILE_HUB_ZXING_TEST_JAR
  )
    throw Error(
      "Set FILE_HUB_JSON_TEST_JAR and FILE_HUB_ZXING_TEST_JAR for native decoder verification.",
    );
  const jars = [
    process.env.FILE_HUB_JSON_TEST_JAR,
    process.env.FILE_HUB_ZXING_TEST_JAR,
  ].join(path.delimiter);
  const compile = spawnSync(
    path.join(process.env.JAVA_HOME, "bin/javac.exe"),
    [
      "-cp",
      jars,
      "-d",
      fixture,
      "android/app/src/main/java/com/personal/filehub/PairingQr.java",
      "android/app/src/main/java/com/personal/filehub/TransferEngine.java",
      "android/app/src/main/java/com/personal/filehub/FolderWatcher.java",
      "tests/java/QrDecodeHarness.java",
    ],
    { encoding: "utf8" },
  );
  if (compile.status !== 0) throw Error(compile.stderr);
  const decoded = spawnSync(
    path.join(process.env.JAVA_HOME, "bin/java.exe"),
    ["-cp", fixture + path.delimiter + jars, "QrDecodeHarness", png],
    { encoding: "utf8" },
  );
  if (decoded.status !== 0) throw Error(decoded.stderr);
  const payload = JSON.parse(decoded.stdout);
  const state = await page.evaluate(() => window.transfers.state());
  expect(payload.fingerprint).toBe(state.device.fingerprint);
  expect(state.addresses).toContain(payload.address);
  const options = dialog.getByRole("combobox");
  if (await options.count()) {
    const addresses = await options.locator("option").allTextContents();
    await options.selectOption(addresses.at(-1));
    await expect(image).toBeVisible();
    expect(await image.getAttribute("src")).not.toBe("");
  }
  for (const theme of ["light", "dark"]) {
    await page.evaluate((theme) => {
      document.documentElement.dataset.theme = theme;
    }, theme);
    for (const width of [360, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.bringToFront();
      await page.screenshot({
        path: `docs/screenshots/qr-pairing-${theme}-${width}.png`,
        timeout: 10000,
      });
      expect(
        await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth),
      ).toBe(true);
      const result = await new AxeBuilder({ page })
        .setLegacyMode()
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze();
      expect(result.violations).toEqual([]);
      checks.push({ theme, width, violations: 0 });
    }
  }
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Show pairing QR", exact: true }),
  ).toBeFocused();
  await page
    .getByRole("button", { name: "Show pairing QR", exact: true })
    .click();
  await expect(image).toBeVisible();
  await page.clock.install();
  await page.clock.fastForward(301000);
  await expect(
    dialog.getByText("This QR code expired. Show a new code to continue."),
  ).toBeVisible();
  await expect(image).toHaveCount(0);
  await page.clock.setSystemTime(Date.now());
  await dialog.getByRole("button", { name: "Show a new code" }).click();
  await expect(image).toBeVisible();
  const freshQr = await page.evaluate(async () => {
    const state = await window.transfers.state();
    return window.transfers.pairingQr(state.addresses[0]);
  });
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler("transfer:pairingQr");
    ipcMain.handle("transfer:pairingQr", () => {
      throw Error("Synthetic QR error. Try again.");
    });
  });
  await dialog.getByRole("button", { name: "Show a new code" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Synthetic QR error");
  await expect(
    dialog.getByRole("button", { name: "Show a new code" }),
  ).toBeEnabled();
  await app.evaluate(({ ipcMain }, qr) => {
    ipcMain.removeHandler("transfer:pairingQr");
    ipcMain.handle(
      "transfer:pairingQr",
      () => new Promise((resolve) => setTimeout(() => resolve(qr), 500)),
    );
  }, freshQr);
  await dialog.getByRole("button", { name: "Show a new code" }).click();
  await expect(dialog.getByText("Creating pairing QR…")).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Show a new code" }),
  ).toBeDisabled();
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await page
    .getByRole("button", { name: "Show pairing QR", exact: true })
    .click();
  await expect(image).toBeVisible();
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  const emptyState = { ...state, addresses: [] };
  await app.evaluate(({ ipcMain }, state) => {
    ipcMain.removeHandler("transfer:state");
    ipcMain.handle("transfer:state", () => state);
  }, emptyState);
  await page.clock.fastForward(1000);
  await page
    .getByRole("button", { name: "Show pairing QR", exact: true })
    .click();
  await expect(
    dialog.getByText(
      "Connect this PC to a private Wi-Fi or wired network, then try again.",
    ),
  ).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Show a new code" }),
  ).toBeDisabled();
  expect(errors).toEqual([]);
  await fs.writeFile(
    "docs/qr-pairing-validation.json",
    JSON.stringify(
      {
        date: new Date().toISOString(),
        realElectron: true,
        nativeZxingPngDecode: true,
        cameraFramesNotTested: true,
        expiryRefresh: true,
        errorRecovery: true,
        busyAndCancelledGeneration: true,
        escapeFocus: true,
        noNetwork: true,
        responsive: checks,
      },
      null,
      2,
    ),
  );
  console.log(
    "Real Electron QR sheet: native ZXing PNG decode, six rendered/theme/axe states, expiry, refresh, error, no-network and dismissal passed.",
  );
} finally {
  await app.close();
}
