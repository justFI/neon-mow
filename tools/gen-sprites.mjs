// 把 assets/sprites/*.png 转成 src/sprites-data.js（dataURL 内联）
// 浏览器单文件版直接用 dataURL；小游戏端走包内文件路径，见 sprites.js
import fs from 'node:fs';
import path from 'node:path';

const root = '/Users/yangyaohui/Doubao/chats/2026-11-20/new-chat/neon-mow';
const dir = path.join(root, 'assets/sprites');
const out = path.join(root, 'src/sprites-data.js');

const files = fs.readdirSync(dir).filter((f) => f.endsWith('.png')).sort();
const lines = ['// 自动生成：tools/gen-sprites.mjs，勿手改', 'export const SPRITE_DATA = {'];
for (const f of files) {
  const name = f.replace(/\.png$/, '');
  const b64 = fs.readFileSync(path.join(dir, f)).toString('base64');
  lines.push(`  '${name}': 'data:image/png;base64,${b64}',`);
}
lines.push('};', '');
fs.writeFileSync(out, lines.join('\n'));
console.log('sprites:', files.length, 'bytes:', fs.statSync(out).size);
