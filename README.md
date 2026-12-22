# 霓虹割草 Neon Mow

3D 俯视割草生存（horde-survival）游戏：一个法师、一片怪海、一条命。

纯前端实现（Three.js r160，无外部美术与音频素材依赖）：可打包成单文件 HTML 直接在浏览器打开，也适配了 CrazyGames / Poki 门户 SDK 与抖音小游戏工程壳。海外发行名 **Neon Swarm**。

> 代码基于 [MIT License](LICENSE) 开源；封面插画由 Meshy AI 生成，遵循 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 协议。

## 玩法

- **一局 5 分钟**：攻击全自动，玩家只负责走位与升级三选一，时间条走完即通关。
- **6 把武器**：脉冲枪、环绕刃、新星、链电、秘法陨石、虚空凝视；每把 8 级，满级可进化。
- **4 个章节**：翠原 → 石廊 → 深渊 → 深渊核心，每章切换地块、雾色与氛围。
- **Boss 与模式**：4 波「恶魔领主」（先锋 / 狂怒 / 深渊 / 终焉）多阶段弹幕；通关后可继续无尽模式；另有 Boss Rush 挑战与三档难度（普通 / 困难 / 噩梦）。
- **局外成长**：晶核 + 6 项永久强化（每项 5 级）、每日任务、最佳纪录；支持看广告复活与晶核翻倍。
- **美术与音频**：角色、怪物、地块由 Three.js 离线渲染成 2.5D 卡通精灵；技能特效为分层合成 + 泛光后期。音效与 BGM 由脚本离线合成（浏览器端 WebAudio，小游戏端 wav 文件）。
- **多端**：桌面键鼠 + 移动端触控；内置中英文文案（`src/i18n.js`）。

## 操作

| 平台 | 移动 | 冲刺 |
|---|---|---|
| 触屏 | 左半屏按住拖动 | 右下角按钮 |
| 键鼠 | `W A S D` / 方向键 | `Space` / `Shift` |

## 快速开始

**直接玩**：双击 `霓虹割草_可玩版.html`（单文件，three.js、精灵图与音频已内联，不需要本地服务器）。

**开发模式**：`web/index.html` 是 ESM 入口，用任意静态服务器指向仓库根目录即可，例如：

```bash
python3 -m http.server 8000
# 浏览器打开 http://localhost:8000/web/
```

**重新构建 / 回归**：

```bash
node tools/build.mjs      # 生成单文件版、CrazyGames / Poki 包与抖音小游戏 bundle
node tools/sim.mjs        # 5 分钟纯逻辑数值压测
node tools/flow-fast.mjs  # 固定步长全流程回归
node tools/flow.mjs       # 实时全状态流回归
```

截图 / 录屏类脚本依赖 Playwright：首次使用先 `cd tools && npm install`。

## 目录

```
.
├─ 霓虹割草_可玩版.html  单文件可玩版（构建产物）
├─ src/                 源码（入口 main.js，数值配置 config.js）
├─ web/index.html       浏览器开发入口（ESM）
├─ minigame/            抖音小游戏工程壳（game.json / project.config.json / shims.js / game.js / assets / audio）
├─ vendor/              three.js r160 及后期模块
├─ assets/              精灵图、封面与参考图
├─ docs/                海外门户商店文案
└─ tools/               构建、仿真、截图与回归脚本
```

## 平台接入

- **Web / CrazyGames / Poki**：`src/platform.js` 与 `src/webads.js` 封装了平台 SDK（生命周期上报、激励视频、插屏）；无 SDK 时自动回退为浏览器模拟。
- **抖音小游戏**：`minigame/` 可直接用抖音开发者工具打开（竖屏）。使用前：
  1. `minigame/project.config.json` 的 `appid` 填自己的小游戏 AppID；
  2. `src/config.js` 的 `ADS.rewardedUnitId` 填流量主激励视频广告位 ID（留空时 `showRewarded()` 返回 `false`，不会伪造奖励）；
  3. 改完源码或素材后重新执行 `node tools/build.mjs`。

## 许可与致谢

- 代码：[MIT License](LICENSE)
- 封面插画：Meshy AI 生成，[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- 渲染引擎：[three.js](https://threejs.org/) r160（MIT）