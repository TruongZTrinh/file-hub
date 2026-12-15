import { _electron as electron, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import fs from "node:fs/promises";
import path from "node:path";
const previewExe = process.env.FILE_HUB_PREVIEW_EXE;
const prefix = previewExe ? "packaged-transfer" : "transfer";
const root = process.cwd(),
  stamp = Date.now();
const manifest = JSON.parse(await fs.readFile("package.json", "utf8"));
const captureScreenshots = process.env.FILE_HUB_QA_SCREENSHOTS !== "0";
async function screenshot(page, name) {
  if (!captureScreenshots) return;
  await page.bringToFront();
  await page.screenshot({
    path: `docs/screenshots/${name}.png`,
    fullPage: true,
    timeout: 10000,
  });
}
const fixtures = path.join(root, ".test-tmp", `transfer-ui-${stamp}`);
await fs.mkdir(fixtures, { recursive: true });
const receive = path.join(fixtures, "received");
await fs.mkdir(receive);
const file = path.join(fixtures, "video-preview.bin");
const bytes = Buffer.alloc(2 * 1024 * 1024 + 9, 57);
await fs.writeFile(file, bytes);
const applications = [];
let clipboardBackup;
const errors = [];
const reports = [];
async function launch(label) {
  const env = {
    ...process.env,
    FILE_HUB_TEST_DATA: path.join(
      root,
      ".test-runtime",
      `transfer-${label}-${stamp}`,
    ),
  };
  delete env.ELECTRON_RUN_AS_NODE;
  const app = await electron.launch({
    ...(previewExe ? { executablePath: previewExe } : {}),
    args: [
      ...(previewExe ? [`--user-data-dir=${env.FILE_HUB_TEST_DATA}`] : ["."]),
      "--disable-backgrounding-occluded-windows",
      "--disable-renderer-backgrounding",
    ],
    cwd: root,
    env,
    timeout: 60000,
  });
  if (previewExe) {
    const actual = await app.evaluate(({ app }) => ({
      profile: app.getPath("userData"),
      packaged: app.isPackaged,
      version: app.getVersion(),
    }));
    expect(actual.profile).toBe(env.FILE_HUB_TEST_DATA);
    expect(actual.packaged).toBe(true);
    expect(actual.version).toBe(manifest.version);
  }
  applications.push(app);
  // A visible native window keeps packaged Chromium screenshot compositing active.
  await app.evaluate(({ BrowserWindow }) => {
    for (const window of BrowserWindow.getAllWindows()) window.show();
  });
  const page = await app.firstWindow();
  page.on("pageerror", (e) => errors.push(e.message));
  await expect(
    page.getByRole("heading", { name: "Your files. Next device." }),
  ).toBeVisible({ timeout: 30000 });
  return { app, page };
}
await fs.mkdir("docs/screenshots", { recursive: true });
try {
  const a = await launch("left"),
    b = await launch("right");
  clipboardBackup = await a.app.evaluate(({ clipboard }) =>
    clipboard.readText(),
  );
  await a.page
    .getByRole("button", { name: "Enable transfers", exact: true })
    .click();
  await b.page
    .getByRole("button", { name: "Enable transfers", exact: true })
    .click();
  await expect(
    a.page.getByRole("button", { name: "Turn transfers off" }),
  ).toBeVisible();
  await expect(
    b.page.getByRole("button", { name: "Turn transfers off" }),
  ).toBeVisible();
  const bState = await b.page.evaluate(() => window.transfers.state());
  await a.page
    .getByLabel("Connect by address")
    .fill(`127.0.0.1:${bState.device.port}`);
  await a.page.getByRole("button", { name: "Connect", exact: true }).click();
  await a.page
    .getByRole("button", { name: "Pair", exact: true })
    .first()
    .click();
  await expect(a.page.locator(".pair-code")).toBeVisible();
  await expect(b.page.locator(".pair-code")).toBeVisible();
  expect(await a.page.locator(".pair-code").textContent()).toBe(
    await b.page.locator(".pair-code").textContent(),
  );
  await screenshot(a.page, `${prefix}-pairing`);
  await a.page
    .getByRole("button", { name: "Codes match", exact: true })
    .click();
  await b.page
    .getByRole("button", { name: "Codes match", exact: true })
    .click();
  await expect(
    a.page.getByRole("button", { name: "Send files", exact: true }),
  ).toBeVisible({ timeout: 15000 });
  await expect(
    b.page.getByRole("button", { name: "Send files", exact: true }),
  ).toBeVisible();
  await b.app.evaluate(({ dialog }, destination) => {
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [destination],
    });
  }, receive);
  await b.page
    .getByRole("button", { name: "Choose receive folder", exact: true })
    .click();
  await expect(b.page.locator(".receive-path")).toHaveText(receive);
  await a.app.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [file],
    });
  }, file);
  await a.page.getByRole("button", { name: "Send files", exact: true }).click();
  await expect(
    b.page.getByRole("button", { name: "Accept files", exact: true }),
  ).toBeVisible();
  expect(await fs.readdir(receive)).toEqual([]);
  await screenshot(b.page, `${prefix}-approval`);
  await b.page
    .getByRole("button", { name: "Accept files", exact: true })
    .click();
  await expect(
    a.page.getByText("Verified & complete", { exact: true }),
  ).toBeVisible({ timeout: 20000 });
  expect(await fs.readFile(path.join(receive, "video-preview.bin"))).toEqual(
    bytes,
  );
  await b.page.getByRole("button", { name: "Send text", exact: true }).click();
  await b.page.getByLabel("Text or URL").fill("https://example.test/file-hub");
  await b.page
    .getByRole("button", { name: "Send text", exact: true })
    .last()
    .click();
  await expect(
    a.page.getByRole("button", { name: "Accept text", exact: true }),
  ).toBeVisible();
  await a.page
    .getByRole("button", { name: "Accept text", exact: true })
    .click();
  await a.page
    .getByRole("button", { name: "Copy received text", exact: true })
    .click();
  expect(await a.app.evaluate(({ clipboard }) => clipboard.readText())).toBe(
    "https://example.test/file-hub",
  );
  for (const theme of ["light", "dark"]) {
    await a.page.evaluate((theme) => {
      document.documentElement.dataset.theme = theme;
    }, theme);
    for (const width of [360, 768, 1440]) {
      await a.page.setViewportSize({ width, height: 1000 });
      await a.page.evaluate(() => {
        document.activeElement?.blur();
        window.scrollTo(0, 0);
      });
      await screenshot(a.page, `${prefix}-${theme}-${width}`);
      expect(
        await a.page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      ).toBe(true);
      const result = await new AxeBuilder({ page: a.page })
        .setLegacyMode()
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze();
      reports.push({
        theme,
        width,
        violations: result.violations.map((v) => ({
          id: v.id,
          impact: v.impact,
          nodes: v.nodes.length,
        })),
      });
      expect(result.violations).toEqual([]);
    }
  }
  expect(await a.page.evaluate(() => typeof window.require)).toBe("undefined");
  expect(await a.page.evaluate(() => typeof window.process)).toBe("undefined");
  expect(errors).toEqual([]);
  await fs.writeFile(
    previewExe
      ? `docs/packaged-${manifest.version}-validation.json`
      : "docs/transfer-electron-validation.json",
    JSON.stringify(
      {
        date: new Date().toISOString(),
        realElectronInstances: 2,
        screenshotCapturePassed: captureScreenshots,
        pairing: true,
        mutualApproval: true,
        multiFileTransportUnitTests: true,
        approvalBeforeWrite: true,
        verifiedBytes: bytes.length,
        reverseTextAndClipboard: true,
        responsive: reports,
        rendererErrors: errors,
        physicalLanAndroid: false,
      },
      null,
      2,
    ),
  );
  console.log(
    "Two real Electron endpoints: pairing, approval, file bytes, reverse text, isolation and six responsive/axe states passed.",
  );
} finally {
  if (clipboardBackup !== undefined && applications[0]) {
    await applications[0]
      .evaluate(({ clipboard }, previous) => {
        if (clipboard.readText() === "https://example.test/file-hub")
          clipboard.writeText(previous);
      }, clipboardBackup)
      .catch(() => {});
  }
  await Promise.all(applications.map((a) => a.close()));
}
