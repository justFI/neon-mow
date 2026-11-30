// 离线导出小游戏音频：用 headless Chrome 加载 src/audio.js（与实时播放同一套合成代码），
// 经 OfflineAudioContext 渲染出 minigame/audio/*.wav
//   SFX：22050 Hz 单声道 16-bit，每个音效峰值归一到 0.7
//   BGM：16000 Hz 单声道 16-bit，8 小节无缝循环（bgm_calm / bgm_boss 共用同一增益基准）
// 用法：node tools/gen-audio.mjs
import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const outDir = path.join(root, 'minigame', 'audio');
const SFX_SR = 22050;
const BGM_SR = 16000;
const SFX_NAMES = ['shoot', 'hit', 'kill', 'nova', 'bolt', 'hurt', 'levelup', 'chest',
  'click', 'crit', 'pick', 'boss', 'death', 'revive', 'dash', 'meteor', 'magnet', 'bomb'];

// ---- 静态服务（ES module 需要 http 源）----
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const f = path.join(root, p);
  if (!f.startsWith(root + path.sep) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) {
    res.writeHead(404); res.end(); return;
  }
  res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;

const browser = await chromium.launch({
  channel: 'chrome', headless: true,
  args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'],
});
try {
  const page = await browser.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(`http://127.0.0.1:${port}/tools/audio-render.html`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.AudioLib, null, { timeout: 15000 });
  if (errs.length) throw new Error('render page error: ' + errs.join(' | '));

  fs.mkdirSync(outDir, { recursive: true });
  // 清理旧产物，避免残留文件被误打进包
  for (const f of fs.readdirSync(outDir)) if (f.endsWith('.wav')) fs.unlinkSync(path.join(outDir, f));

  const writeWav = (file, samples, sr) => {
    const n = samples.length;
    const buf = Buffer.alloc(44 + n * 2);
    buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVE', 8);
    buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
    buf.writeUInt32LE(sr, 24); buf.writeUInt32LE(sr * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
    buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
    for (let i = 0; i < n; i++) {
      const v = Math.max(-1, Math.min(1, samples[i]));
      buf.writeInt16LE(Math.round(v < 0 ? v * 32768 : v * 32767), 44 + i * 2);
    }
    fs.writeFileSync(path.join(outDir, file), buf);
    return buf.length;
  };
  const peakOf = (a) => { let p = 0; for (const v of a) { const x = Math.abs(v); if (x > p) p = x; } return p; };

  const report = [];
  for (const name of SFX_NAMES) {
    const pcm = await page.evaluate(([n, sr]) => window.AudioLib.renderSfxPcm(n, sr), [name, SFX_SR]);
    const p = peakOf(pcm) || 1;
    const k = 0.7 / p;
    const scaled = pcm.map((v) => v * k);
    const bytes = writeWav(`${name}.wav`, scaled, SFX_SR);
    report.push([`${name}.wav`, bytes, (scaled.length / SFX_SR).toFixed(2) + 's']);
  }

  // BGM：两条轨共用一个增益基准，峰值最高的一条归一到 0.8
  const calm = await page.evaluate(() => window.AudioLib.renderBgmPcm('calm', 0.5, 16000));
  const boss = await page.evaluate(() => window.AudioLib.renderBgmPcm('boss', 1, 16000));
  const bp = Math.max(peakOf(calm), peakOf(boss)) || 1;
  const kb = 0.8 / bp;
  for (const [file, arr] of [['bgm_calm.wav', calm], ['bgm_boss.wav', boss]]) {
    const bytes = writeWav(file, arr.map((v) => v * kb), BGM_SR);
    report.push([file, bytes, (arr.length / BGM_SR).toFixed(3) + 's loop']);
  }
  if (errs.length) throw new Error('render error: ' + errs.join(' | '));

  let total = 0;
  for (const [f, bytes, len] of report) {
    total += bytes;
    console.log(`${f.padEnd(16)} ${(bytes / 1024).toFixed(1).padStart(8)} KB  ${len}`);
  }
  console.log(`TOTAL ${(total / 1024).toFixed(0)} KB (${(total / 1024 / 1024).toFixed(2)} MB) -> ${path.relative(root, outDir)}/`);
} finally {
  await browser.close();
  server.close();
}
