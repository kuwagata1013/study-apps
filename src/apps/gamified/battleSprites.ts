// 戦闘の演出に使う絵。キャラは止まった絵1枚ずつで、動き（踏みこみ・斬撃・光・ビームなど）はすべてプログラムで付ける
// - 冒険者：ユーザーが用意した緑の背景の絵から、背景を消してドットの格子（1ドット＝15px）に合わせ直したもの（84×84 ドット）
// - ボス：ユーザーが作り直した緑の背景のカタツムリの動画から、じっとしている5コマを平均して、ドットの格子（1ドット＝5.75px）に合わせ直したもの（90×59 ドット）。
//   鮮やかな緑（背景と、その上の影）だけを消す。殻の深緑は緑の強さが小さいので残る
import heroStandUrl from '../../assets/battle/hero_stand.png';
import bossStillUrl from '../../assets/battle/boss_stand.png';

export const HERO_STAND = { src: heroStandUrl, w: 84, h: 84 };
export const BOSS_STILL = { src: bossStillUrl, w: 90, h: 59 };

// ボスの止まった絵（クエストタブのカードにも使う）
export const BOSS_STILL_URL = bossStillUrl;

// 戦闘が始まってから画像を読み込むと一瞬消えるので、ゲーム版を開いたら先に読んでおく
let preloaded = false;
export const preloadBattleSprites = () => {
  if (preloaded || typeof Image === 'undefined') return;
  preloaded = true;
  for (const src of [HERO_STAND.src, BOSS_STILL.src]) {
    const img = new Image();
    img.decoding = 'async';
    img.src = src;
  }
};
