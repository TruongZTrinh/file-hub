import { _electron as electron, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import fs from "node:fs/promises";
import path from "node:path";
const root = process.cwd();
const fixture = path.join(root, ".test-tmp", `electron-${Date.now()}`);
await fs.mkdir(fixture, { recursive: true });
await fs.writeFile(path.join(fixture, "photo  one.txt"), "synthetic duplicate");
await fs.writeFile(path.join(fixture, "other.txt"), "synthetic duplicate");
await fs.writeFile(path.join(fixture, "unique.md"), "unique synthetic entry");
const env = {
  ...process.env,
  FILE_HUB_TEST_DATA: path.join(root, ".test-runtime", `qa-${Date.now()}`),
};
delete env.ELECTRON_RUN_AS_NODE;
const application = await electron.launch({
  args: ["."],
  cwd: root,
  env,
  timeout: 60000,
});
const reports = [];
try {
  const page = await application.firstWindow();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page
    .getByRole("button", { name: "Connected files", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Files, in good order." }),
  ).toBeVisible();
  expect(await page.evaluate(() => typeof window.require)).toBe("undefined");
  expect(await page.evaluate(() => typeof window.process)).toBe("undefined");
  const preferences = await application.evaluate(({ BrowserWindow }) => {
    const p =
      BrowserWindow.getAllWindows()[0].webContents.getLastWebPreferences();
    return {
      nodeIntegration: p.nodeIntegration,
      contextIsolation: p.contextIsolation,
      sandbox: p.sandbox,
    };
  });
  expect(preferences).toEqual({
    nodeIntegration: false,
    contextIsolation: true,
    sandbox: true,
  });
  await application.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [folder],
    });
  }, fixture);
  await page
    .getByRole("button", { name: "Connect folder", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("Indexed 3 files");
  await page
    .getByRole("button", { name: "Find duplicates", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("Hashed 2");
  await page
    .getByRole("button", { name: "Verified duplicates", exact: true })
    .click();
  await expect(page.locator(".file-row")).toHaveCount(2);
  await page
    .getByRole("button", { name: "Connected files", exact: true })
    .click();
  const select = () =>
    page.locator('input[aria-label="Select photo  one.txt"]');
  await select().check();
  await page
    .getByRole("button", { name: "Preview changes", exact: true })
    .click();
  await expect(
    page.getByRole("region", { name: "Rename preview" }),
  ).toContainText("photo one.txt");
  await application.evaluate(({ dialog }) => {
    dialog.showMessageBox = async () => ({
      response: 0,
      checkboxChecked: false,
    });
  });
  await page
    .getByRole("button", { name: "Apply reviewed renames", exact: true })
    .click();
  expect(await fs.readFile(path.join(fixture, "photo  one.txt"), "utf8")).toBe(
    "synthetic duplicate",
  );
  await select().check();
  await page
    .getByRole("button", { name: "Preview changes", exact: true })
    .click();
  await application.evaluate(({ dialog }) => {
    dialog.showMessageBox = async () => ({
      response: 1,
      checkboxChecked: false,
    });
  });
  await page
    .getByRole("button", { name: "Apply reviewed renames", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("Renamed 1 files");
  expect(await fs.readFile(path.join(fixture, "photo one.txt"), "utf8")).toBe(
    "synthetic duplicate",
  );
  await page
    .getByRole("button", { name: "Undo last batch", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("Restored 1 filenames");
  expect(await fs.readFile(path.join(fixture, "photo  one.txt"), "utf8")).toBe(
    "synthetic duplicate",
  );
  await page.getByRole("button", { name: "Rescan", exact: true }).click();
  await fs.mkdir("docs/screenshots", { recursive: true });
  for (const theme of ["light", "dark"]) {
    if (theme === "dark")
      await page
        .getByRole("button", { name: "Switch appearance", exact: true })
        .click();
    for (const width of [1440, 768, 360]) {
      await page.setViewportSize({ width, height: 960 });
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      const report = await new AxeBuilder({ page })
        .setLegacyMode()
        .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
        .analyze();
      reports.push({ theme, width, violations: report.violations });
      await page.screenshot({
        path: `docs/screenshots/organizer-0.2.0-${theme}-${width}.png`,
        fullPage: true,
      });
    }
    await page.setViewportSize({ width: 1440, height: 960 });
  }
  expect(pageErrors).toEqual([]);
  await fs.writeFile(
    "docs/organizer-0.2.0-validation.json",
    JSON.stringify(
      {
        date: "2026-12-01",
        preferences,
        reports,
        pageErrors,
        journeys: [
          "folder authority",
          "same-size hashing",
          "duplicate view",
          "preview",
          "cancel native confirmation",
          "apply",
          "undo",
          "responsive themes",
        ],
      },
      null,
      2,
    ),
  );
  expect(reports.flatMap((r) => r.violations)).toEqual([]);
  console.log("Electron workflow and six responsive/a11y states passed.");
} finally {
  await application.close();
  if (!fixture.startsWith(path.join(root, ".test-tmp") + path.sep))
    throw Error("Unsafe fixture cleanup");
  await fs.rm(fixture, { recursive: true, force: true });
}
