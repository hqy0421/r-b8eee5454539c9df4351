import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { openChromium } from './chromium.mjs';
import { openServer } from './local.mjs';

test('built workbench plays a real recording, seeks and assembles a reviewable handoff', { timeout: 40000 }, async (t) => {
  const siteRoot = fileURLToPath(new URL('../dist/', import.meta.url));
  const archive = await openServer({ siteRoot });
  t.after(archive.close);
  const browser = await openChromium();
  t.after(browser.close);
  const { cdp } = browser;
  await cdp.enable();
  await cdp.go(archive.url + '/');
  await cdp.until(`document.querySelector('#track-state').dataset.loaded === 'zh' && document.querySelector('#audio').readyState >= 1`);
  await cdp.value('#profile', 'direct');
  await cdp.until(`document.querySelector('#audio').currentSrc.includes('line=direct') && document.querySelector('#audio').readyState >= 2`);
  await cdp.click('[data-chapter="labels"]');
  await cdp.until(`Math.abs(document.querySelector('#audio').currentTime - 31.45) < 0.01 && !document.querySelector('#audio').seeking`);
  await cdp.until(`document.querySelector('#active-caption').textContent.includes('标签')`);
  await cdp.click('#play');
  await cdp.until(`document.querySelector('#audio').currentTime > 31.55`);
  await cdp.click('#pause');
  await cdp.click('#wave-load');
  await cdp.until(`document.querySelector('#wave-info').textContent.includes('64 个采样格')`);
  await cdp.value('#in-point', '31', 'input');
  await cdp.value('#out-point', '33', 'input');
  await cdp.click('#handoff-open');
  await cdp.click('#handoff-prepare');
  await cdp.until(`document.querySelector('#handoff-state').textContent === '交接文件可下载'`);
  const receipt = await cdp.evaluate(`document.querySelector('#receipt-fields').textContent`);
  assert.match(receipt, /CB-NORTH\/A/);
  assert.match(receipt, /96000/);
  assert.ok(cdp.responses.some(({ response }) => response.status === 206 && response.url.includes('use=waveform')));
  assert.ok(cdp.responses.some(({ response }) => response.status === 206 && response.url.includes('use=clip')));
  assert.equal(cdp.errors.length, 0, JSON.stringify(cdp.errors));
});

test('switching to the re-listen version resumes the chapter and keeps drafts per version', { timeout: 40000 }, async (t) => {
  const siteRoot = fileURLToPath(new URL('../dist/', import.meta.url));
  const archive = await openServer({ siteRoot });
  t.after(archive.close);
  const browser = await openChromium();
  t.after(browser.close);
  const { cdp } = browser;
  await cdp.enable();
  await cdp.go(archive.url + '/');
  await cdp.until(`document.querySelector('#track-state').dataset.loaded === 'zh' && document.querySelector('#audio').readyState >= 1`);
  await cdp.value('#profile', 'direct');
  await cdp.until(`document.querySelector('#audio').currentSrc.includes('line=direct') && document.querySelector('#audio').readyState >= 2`);

  // Land inside 「桌上贴标」 and draft a correction for the original volume.
  await cdp.click('[data-chapter="labels"]');
  await cdp.until(`Math.abs(document.querySelector('#audio').currentTime - 31.45) < 0.01 && !document.querySelector('#audio').seeking`);
  await cdp.evaluate(`(() => {
    document.querySelector('#jump-time').value = '33';
    document.querySelector('#jump-form').requestSubmit();
  })()`);
  await cdp.until(`Math.abs(document.querySelector('#audio').currentTime - 33) < 0.02 && !document.querySelector('#audio').seeking`);
  await cdp.click('[data-cue-id="labels"]');
  await cdp.value('#correction-text', '逐张核对标签', 'input');
  await cdp.evaluate(`document.querySelector('#correction-form').requestSubmit()`);
  await cdp.until(`document.querySelector('#correction-info').textContent.includes('已保存')`);

  // Switch revision: playhead follows the same chapter, offset 33 - 31.45 = 1.55.
  await cdp.value('#recording', 'north-cut');
  await cdp.until(`document.querySelector('#track-state').dataset.loaded === 'zh' && document.querySelector('#audio').readyState >= 1`);
  await cdp.until(`Math.abs(document.querySelector('#audio').currentTime - 38.75) < 0.03 && !document.querySelector('#audio').seeking`);
  const note = await cdp.evaluate(`document.querySelector('#version-note').textContent`);
  assert.match(note, /桌上贴标/);
  assert.match(note, /对应进度/);

  // The re-listen version shows its own transcript, without the original draft.
  await cdp.until(`document.querySelector('#transcript').textContent.includes('青色')`);
  await cdp.click('[data-cue-id="labels"]');
  await cdp.until(`document.querySelector('#correction-text').value === '沿 桌沿 逐张 对照 标签'`);

  // Switching back restores the earlier volume's draft.
  await cdp.value('#recording', 'north-master');
  await cdp.until(`document.querySelector('#track-state').dataset.loaded === 'zh' && document.querySelector('#audio').readyState >= 1`);
  await cdp.until(`Math.abs(document.querySelector('#audio').currentTime - 33) < 0.03 && !document.querySelector('#audio').seeking`);
  await cdp.until(`document.querySelector('#transcript').textContent.includes('蓝色')`);
  await cdp.click('[data-cue-id="labels"]');
  await cdp.until(`document.querySelector('#correction-text').value === '逐张核对标签'`);

  assert.equal(cdp.errors.length, 0, JSON.stringify(cdp.errors));
});
