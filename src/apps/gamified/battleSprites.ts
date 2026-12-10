// 戦闘の演出に使う絵。キャラは止まった絵1枚ずつで、動き（踏みこみ・斬撃・光・ビームなど）はすべてプログラムで付ける
// - 冒険者：ユーザーが作り直した緑の背景の剣の動画から選んだ5つのポーズ（HERO_POSES）。止まった絵を切りかえ、動きはプログラムで付ける
// - ボス：ユーザーが作り直した緑の背景のカタツムリの動画から、じっとしている5コマを平均して、ドットの格子（1ドット＝5.75px）に合わせ直したもの（90×59 ドット）。
//   鮮やかな緑（背景と、その上の影）だけを消す。殻の深緑は緑の強さが小さいので残る
import type React from 'react';
import heroPosesUrl from '../../assets/battle/hero_poses.png';
import bossStillUrl from '../../assets/battle/boss_stand.png';

// 冒険者のポーズ（ユーザーが作り直した緑の背景の剣の動画から、5コマを選んで 1ドット＝6px に縮めたもの。174×87 ドットのコマが横に5つ）。
// 同じ動画・同じ格子・同じ枠で切り出しているので、ポーズを切りかえても絵柄も足もとの位置もずれない
export const HERO_POSES = { src: heroPosesUrl, fw: 174, fh: 87, frames: 5 };
export const POSE = { ready: 0, windup: 1, lunge: 2, slash: 3, guard: 4 } as const;
// コマの左端から、体のまん中あたりまでのドット数（立ち位置を合わせるのに使う）
export const HERO_BODY_X = 62;
export const BOSS_STILL = { src: bossStillUrl, w: 90, h: 59 };

// ボスの止まった絵（クエストタブのカードにも使う）
export const BOSS_STILL_URL = bossStillUrl;

// 戦闘が始まってから画像を読み込むと一瞬消えるので、ゲーム版を開いたら先に読んでおく
let preloaded = false;
export const preloadBattleSprites = () => {
  if (preloaded || typeof Image === 'undefined') return;
  preloaded = true;
  for (const src of [HERO_POSES.src, BOSS_STILL.src]) {
    const img = new Image();
    img.decoding = 'async';
    img.src = src;
  }
};

// 冒険者のコマ（1ドット＝var(--z) px）。体のまん中が場面の左から 3% あたりに来るように置く
export const heroBox: React.CSSProperties = {
  width: `calc(${HERO_POSES.fw}px * var(--z))`,
  height: `calc(${HERO_POSES.fh}px * var(--z))`,
  left: `calc(3% - ${HERO_BODY_X - 34}px * var(--z))`
};
// ポーズのコマを映す背景の指定
export const poseStyle = (pose: number): React.CSSProperties => ({
  backgroundImage: `url(${HERO_POSES.src})`,
  backgroundRepeat: 'no-repeat',
  backgroundSize: `calc(${HERO_POSES.fw * HERO_POSES.frames}px * var(--z)) 100%`,
  backgroundPosition: `calc(${-pose * HERO_POSES.fw}px * var(--z)) 0`,
  imageRendering: 'pixelated'
});
