import { _electron as electron, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import fs from "node:fs/promises";
import path from "node:path";
const root = process.cwd();
const env = {
  ...process.env,
  FILE_HUB_TEST_DATA: path.join(
    root,
    ".test-runtime",
    `auto-save-ui-${Date.now()}`,
  ),
};
delete env.ELECTRON_RUN_AS_NODE;
const application = await electron.launch({
  args: [
    ".",
    "--disable-backgrounding-occluded-windows",
    "--disable-renderer-backgrounding",
  ],
  cwd: root,
  env,
});
const peer = "a".repeat(64);
const state = {
  enabled: true,
  autoReceivePeers: [],
  device: {
    name: "Synthetic PC",
    fingerprint: "b".repeat(64),
    host: "127.0.0.1",
    port: 53375,
  },
  addresses: ["192.168.1.2:53375"],
  destination: "C:\\Synthetic\\Screenshots",
  peers: [
    {
      name: "Synthetic phone",
      fingerprint: peer,
      host: "192.168.1.3",
      port: 53375,
    },
  ],
  nearby: [],
  pairs: [],
  jobs: [
    {
      id: "synthetic-text",
      peer: "Synthetic phone",
      direction: "in",
      offer: { files: [], text: "Synthetic shared text" },
      status: "complete",
      bytes: 0,
      total: 0,
      date: Date.now(),
    },
  ],
  notice: "Ready on this LAN.",
};
const responsive = [];
try {
  const page = await application.firstWindow();
  await application.evaluate(({ ipcMain, BrowserWindow }, state) => {
    ipcMain.removeHandler("transfer:state");
    ipcMain.handle("transfer:state", () => state);
    ipcMain.removeHandler("transfer:autoReceive");
    ipcMain.handle("transfer:autoReceive", async (_event, peer, enabled) => {
      await new Promise((resolve) => setTimeout(resolve, 400));
      state.autoReceivePeers = enabled ? [peer] : [];
    });
    ipcMain.removeHandler("transfer:feedbackTimeout");
    ipcMain.handle("transfer:feedbackTimeout", () => 5000);
    ipcMain.removeHandler("transfer:copyText");
    ipcMain.handle("transfer:copyText", () => {});
    const window = BrowserWindow.getAllWindows()[0];
    window.show();
    window.focus();
  }, state);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const checkbox = page.getByRole("checkbox", { name: "Synthetic phone" });
  await expect(checkbox).not.toBeChecked();
  const height = (await page.locator("header").boundingBox()).height;
  await checkbox.click();
  await expect(checkbox).toBeDisabled();
  await expect(checkbox).toBeChecked();
  await expect(checkbox).toBeEnabled();
  await expect(page.locator(".transfer-feedback")).toContainText(
    "Automatic saving enabled",
  );
  expect((await page.locator("header").boundingBox()).height).toBe(height);
  for (const theme of ["light", "dark"]) {
    await page.evaluate((value) => {
      document.documentElement.dataset.theme = value;
    }, theme);
    for (const width of [360, 768, 1440]) {
      await page.setViewportSize({ width, height: 1000 });
      await page.bringToFront();
      await page
        .getByRole("group", { name: "Save watched-folder files automatically" })
        .scrollIntoViewIfNeeded();
      await page.screenshot({
        path: `docs/screenshots/auto-save-${theme}-${width}.png`,
        timeout: 10000,
      });
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      ).toBe(true);
      const result = await new AxeBuilder({ page })
        .setLegacyMode()
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze();
      expect(result.violations).toEqual([]);
      responsive.push({ theme, width, violations: 0 });
    }
  }
  await page.clock.install();
  await page
    .getByRole("button", { name: "Copy received text", exact: true })
    .click();
  await expect(page.locator(".transfer-feedback[role=status]")).toContainText(
    "Text copied",
  );
  await expect(
    page.getByRole("button", { name: "Copy received text", exact: true }),
  ).toBeEnabled();
  await page.clock.fastForward(4000);
  await page
    .getByRole("button", { name: "Copy received text", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Copy received text", exact: true }),
  ).toBeEnabled();
  await page.clock.fastForward(2000);
  await expect(page.locator(".transfer-feedback[role=status]")).toBeVisible();
  await page.clock.fastForward(3100);
  await expect(page.locator(".transfer-feedback[role=status]")).toHaveCount(0);
  await application.evaluate(({ dialog }) => {
    dialog.showOpenDialog = async () => ({ canceled: true, filePaths: [] });
  });
  await page
    .getByRole("button", { name: "Choose receive folder", exact: true })
    .click();
  await expect(page.locator(".receive-path")).toHaveText(state.destination);
  await application.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler("transfer:autoReceive");
    ipcMain.handle("transfer:autoReceive", () => {
      throw Error("Choose a receive folder first.");
    });
  });
  await checkbox.click();
  const alert = page.locator(".transfer-feedback[role=alert]");
  await expect(alert).toContainText("Choose a receive folder first.");
  await expect(alert).not.toContainText("Error invoking remote method");
  await page.clock.fastForward(30000);
  await expect(alert).toBeVisible();
  await alert.getByRole("button", { name: "Dismiss" }).click();
  await expect(alert).toHaveCount(0);
  expect(errors).toEqual([]);
  await fs.writeFile(
    "docs/auto-save-ui-validation.json",
    JSON.stringify(
      {
        date: new Date().toISOString(),
        realElectronRenderer: true,
        syntheticIpcSettings: true,
        actualFileSavingTestedSeparately: true,
        successAndBusy: true,
        errorDismissalAndPersistence: true,
        repeatedSuccessTimer: true,
        cancelledFolderPicker: true,
        headerHeightUnchanged: true,
        responsive,
      },
      null,
      2,
    ),
  );
  console.log(
    "Automatic saving UI: six rendered/theme/axe states, busy, success, repeated feedback timing, cancellation and persistent errors passed.",
  );
} finally {
  await application.close();
}
