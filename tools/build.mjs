import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
process.chdir(root);

const run = (cmd) => {
  console.log('>', cmd);
  execSync(cmd, { stdio: 'inherit' });
};

// 1) 浏览器单文件版
run('npx --yes esbuild src/main.js --bundle --format=iife --minify --target=es2020 --alias:three=./vendor/three.min.js ' +
    '--outfile=build/main.bundle.js');

const tpl = fs.readFileSync('web/index.html', 'utf8');
const js = fs.readFileSync('build/main.bundle.js', 'utf8').replace(/<\/script>/g, '<\\/script>');
const inline = `<script>\n${js}\n</script>`;
const outHtml = tpl.replace(
  '<script type="module" src="../src/main.js"></script>',
  () => inline
);
fs.writeFileSync('霓虹割草_可玩版.html', outHtml);
const kb = (fs.statSync('霓虹割草_可玩版.html').size / 1024).toFixed(0);
console.log(`✓ 单文件版 霓虹割草_可玩版.html  ${kb} KB`);

// 3) 海外 H5 门户提交包（Poki / CrazyGames）：剔除未使用的封面大图（约省 370KB）+ 各自 SDK 注入
run('npx --yes esbuild src/main.js --bundle --format=iife --minify --target=es2020 ' +
    '--alias:three=./vendor/three.min.js --define:__NO_COVER__=true ' +
    '--outfile=build/main.portal.bundle.js');
const portalJs = fs.readFileSync('build/main.portal.bundle.js', 'utf8').replace(/<\/script>/g, '<\\/script>');
const portalHtmlBase = tpl.replace(
  '<script type="module" src="../src/main.js"></script>',
  () => `<script>\n${portalJs}\n</script>`
);

const portals = {
  poki: `<script>window.__WEB_PLATFORM__='poki';</script><script src="https://game-cdn.poki.com/scripts/v2/poki-sdk.js"></script>`,
  // CrazyGames Basic Launch 阶段平台强制禁用广告；升至 Full Launch 时去掉 window.__DISABLE_ADS__=true; 即可启用激励/插屏广告
  crazygames: `<script>window.__WEB_PLATFORM__='crazygames';window.__DISABLE_ADS__=true;</script><script src="https://sdk.crazygames.com/crazygames-sdk-v3.js"></script>`,
};
for (const [name, tags] of Object.entries(portals)) {
  const dir = `web-dist/${name}`;
  fs.mkdirSync(dir, { recursive: true });
  const html = portalHtmlBase.replace('<body>', () => `<body>\n${tags}`);
  fs.writeFileSync(`${dir}/index.html`, html);
  console.log(`✓ 海外门户包 ${dir}/index.html  ${(html.length / 1024).toFixed(0)} KB`);

  const zipPath = `web-dist/霓虹割草_${name}.zip`;
  try {
    execSync(`cd "${dir}" && zip -q -r "../霓虹割草_${name}.zip" index.html`, { stdio: 'inherit' });
  } catch {
    execSync(
      `python3 -c "import zipfile; z=zipfile.ZipFile('${zipPath}','w',zipfile.ZIP_DEFLATED); z.write('${dir}/index.html','index.html'); z.close()"`,
      { stdio: 'inherit' }
    );
  }
  const zkb = (fs.statSync(zipPath).size / 1024).toFixed(0);
  console.log(`✓ 门户压缩包 ${zipPath}  ${zkb} KB`);
}

// 2) 抖音小游戏包
run('npx --yes esbuild minigame/entry.js --bundle --format=iife --minify --target=es2020 --alias:three=./vendor/three.min.js ' +
    '--outfile=minigame/game.js');

const gkb = (fs.statSync('minigame/game.js').size / 1024).toFixed(0);
console.log(`✓ 抖音小游戏 main bundle  minigame/game.js  ${gkb} KB`);
