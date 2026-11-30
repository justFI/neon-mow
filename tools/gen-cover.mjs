// 把 assets/cover/cover.jpg 内联成 src/cover-data.js（浏览器单文件版用 dataURL）
// 小游戏端不做内联，直接走包内路径 assets/cover/cover.jpg，见 hud.js 的 _loadCover()
import fs from 'node:fs';
import path from 'node:path';

const root = '/Users/yangyaohui/Doubao/chats/2026-11-20/new-chat/neon-mow';
const src = path.join(root, 'assets/cover/cover.jpg');
const out = path.join(root, 'src/cover-data.js');

const b64 = fs.readFileSync(src).toString('base64');
const body = `// 自动生成：tools/gen-cover.mjs，勿手改\nexport const COVER_DATAURL = 'data:image/jpeg;base64,${b64}';\n`;
fs.writeFileSync(out, body);
console.log('cover data:', Math.round(body.length / 1024), 'KB (jpg', Math.round(fs.statSync(src).size / 1024), 'KB)');
