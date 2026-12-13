import assert from 'node:assert/strict';
import { readFile, realpath, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { arch, platform, release, version } from 'node:os';
import { _electron as electron } from 'playwright';

const root = process.env.ACCEPTANCE_DIR;
const evidence = join(root, 'evidence');
const config = JSON.parse(await readFile(join(root, 'config.json'), 'utf8'));
const paths = { project: join(evidence, 'native-box.3dstudio'), gcode: join(evidence, 'native-box.gcode') };
const report = {
  host: { platform: platform(), architecture: arch(), release: release(), version: version() },
  firstLaunch: false, save: false, reopen: false, export: false,
  fileDialogs: 'Fixed test paths; application IPC and filesystem operations ran normally.',
};
const rendererErrors = [];
const app = await electron.launch({
  executablePath: config.binary,
  args: [`--user-data-dir=${config.profile}`],
  timeout: 60_000,
});
const appProcess = app.process();
let page;
async function record(step) {
  report[step] = true;
  console.log(`Passed ${step} on ${report.host.platform}.`);
  await writeFile(join(evidence, 'run.json'), JSON.stringify(report, null, 2));
}

try {
  page = await app.firstWindow({ timeout: 45_000 });
  page.setDefaultTimeout(30_000);
  page.on('pageerror', error => rendererErrors.push(String(error)));
  const button = name => page.getByRole('button', { name, exact: true });
  const status = text => page.getByRole('status').filter({ hasText: text }).waitFor();
  await page.getByRole('heading', { name: 'Make something' }).waitFor();
  assert.equal(await page.getByRole('list', { name: 'Objects on the build plate' }).getByRole('button').count(), 0);
  const actual = await app.evaluate(({ app }) => ({
    arch: process.arch, electron: process.versions.electron, appVersion: app.getVersion(),
    packaged: app.isPackaged, profile: app.getPath('userData'), path: process.execPath,
  }));
  assert.equal(actual.arch, config.expectedArch ?? "x64");
  assert.equal(actual.appVersion, '0.7.7');
  assert.equal(actual.packaged, true);
  assert.equal(await realpath(actual.profile), await realpath(config.profile));
  report.runtime = actual;
  await record('firstLaunch');
  await page.screenshot({ path: join(evidence, 'first-launch.png') });

  await app.evaluate(({ dialog }, paths) => {
    const save = dialog.showSaveDialog.bind(dialog);
    dialog.showSaveDialog = (window, options) => {
      if (options.title === 'Save project') return Promise.resolve({ canceled: false, filePath: paths.project });
      if (options.title === 'Export G-code') return Promise.resolve({ canceled: false, filePath: paths.gcode });
      return save(window, options);
    };
    const open = dialog.showOpenDialog.bind(dialog);
    dialog.showOpenDialog = (window, options) => options.title === 'Open a design project'
      ? Promise.resolve({ canceled: false, filePaths: [paths.project] })
      : open(window, options);
    const message = dialog.showMessageBox.bind(dialog);
    dialog.showMessageBox = (window, options) => options.message === 'Close without saving?'
      ? Promise.resolve({ response: 1 })
      : message(window, options);
  }, paths);

  await button('Guided lessons').click();
  await button('Create your first model').click();
  await button('Add practice box').click();
  async function size(dimension, value) {
    const input = page.getByRole('textbox', { name: dimension, exact: true });
    await input.fill(String(value));
    await input.press('Enter');
  }
  await size('Width (X)', 40);
  await size('Depth (Y)', 24);
  await button('Continue to save').click();
  await button('Save practice project').click();
  await status('Saved native-box.3dstudio');
  await record('save');

  await button('New').click();
  await status('New project');
  await button('Open').click();
  await status('Opened native-box.3dstudio');
  assert.ok(await page.getByRole('button', { name: /Box/ }).count());
  await record('reopen');
  await page.screenshot({ path: join(evidence, 'reopened-project.png') });

  await writeFile(join(actual.profile, 'orca-paths.json'), JSON.stringify({ binary: config.slicer, profiles: config.profiles }));
  await button('Print Setup').click();
  await page.getByRole('combobox', { name: 'Printer', exact: true }).selectOption('p1s');
  await page.getByText('Local slicer ready', { exact: true }).waitFor({ timeout: 75_000 });
  await button('Generate layer preview').click();
  await page.getByRole('heading', { name: 'Preview ready' }).waitFor({ timeout: 120_000 });
  await page.screenshot({ path: join(evidence, 'p1s-preview.png') });
  await page.getByRole('button', { name: /Export G-code/ }).click();
  await status('Exported native-box.gcode');
  await record('export');
} catch (error) {
  report.error = String(error);
  if (page) {
    report.body = await page.locator('body').innerText({ timeout: 3_000 }).catch(() => '');
    await page.screenshot({ path: join(evidence, 'failure.png'), timeout: 3_000 }).catch(() => {});
  }
  throw error;
} finally {
  report.rendererErrors = rendererErrors;
  await writeFile(join(evidence, 'run.json'), JSON.stringify(report, null, 2));
  let deadline;
  try {
    await Promise.race([
      app.close(),
      new Promise(resolve => { deadline = setTimeout(resolve, 8_000); }),
    ]);
  } finally {
    clearTimeout(deadline);
    if (appProcess.exitCode === null && appProcess.signalCode === null) appProcess.kill();
  }
}
