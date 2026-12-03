import { Platform } from './platform.js';
import { Game } from './game.js';
import { loadSprites } from './sprites.js';
import { t } from './i18n.js';

// 先加载 three.js 预渲染的立绘素材，再创建游戏
async function boot() {
  if (!Platform.isMini) Platform.loadingStart();
  await loadSprites();
  const game = new Game();
  game.start();
  globalThis.__NEON_MOW__ = game;

  if (Platform.isMini) {
    console.log('[NM] boot', Platform.w, Platform.h, Platform.dpr, Platform.canvas && Platform.canvas.width);
    try {
      if (game.post) console.log('[NM] post', JSON.stringify(game.post.diag), 'exposure=' + game.post.exposure);
    } catch (e) { /* 静默 */ }

    // 调试模式：本地存储 nm_autocard=1 时自动选卡，方便连续观察战斗画面
    const autoCard = Number(Platform.loadSave('nm_autocard')) === 1;
    console.log('[NM] autocard=' + (autoCard ? 1 : 0));
    if (autoCard) {
      const origOpen = game._openLevelUp.bind(game);
      game._openLevelUp = () => {
        origOpen();
        if (game.offers && game.offers.length) game._pickOffer(0);
      };
    }

    let last = '';
    setInterval(() => {
      const sig = game.state + '|' + Math.floor(game.time) + '|' + game.stats.kills;
      if (sig === last) return;
      last = sig;
      console.log('[NM] state', game.state, 't=' + game.time.toFixed(1), 'kills=' + game.stats.kills,
        'lv=' + game.level, 'hp=' + Math.round(game.player.hp), 'fps=' + Math.round(game._fps || 0),
        'post=' + (game.post ? game.post.enabled : '-'));
    }, 3000);
  } else {
    try { document.title = t('霓虹割草'); } catch (e) {}
    const hint = document.getElementById('hint');
    if (hint) hint.remove();
    Platform.loadingFinished();
    // 开局直接进入游戏画面，让玩家立即开始操作（仅 ?nm_ready=1 时停留在封面）
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('nm_ready') !== '1') {
        game._startRun(true);
      }
    } catch (e) {
      game._startRun(true);
    }
    let rt = 0;
    window.addEventListener('resize', () => {
      clearTimeout(rt);
      rt = setTimeout(() => game.onResize(), 120);
    });
  }

  return game;
}

export default boot();
