// 戦闘の演出に使うコマ割り画像（ユーザーが用意した動画から、白い背景を消して書き出したもの）
// 白い背景は「画面の端からつながっている白」だけを消している（白い服の中まで透けないように）。足もとの薄い影も消した
// 1枚の画像に、同じ大きさのコマが左上から右へ cols 個ずつ並んでいる。冒険者どうし・ボスどうしは同じ枠で切り出しているので、
// 待機と攻撃を切りかえても位置がずれない
import heroIdleUrl from '../../assets/battle/hero_idle.webp';
import heroAttackUrl from '../../assets/battle/hero_attack.webp';
import bossIdleUrl from '../../assets/battle/boss_idle.webp';
import bossBeamUrl from '../../assets/battle/boss_beam.webp';
import bossStillUrl from '../../assets/battle/boss_still.webp';

export interface SpriteSheet {
  src: string;
  fw: number; // 1コマの幅（px）
  fh: number; // 1コマの高さ（px）
  frames: number;
  cols: number;
  fps: number; // 再生する速さ（1秒あたりのコマ数）
}

// 冒険者（右向き）：構えて立っている → 剣を抜いて斬る（大きく斬るのは 23 コマ目あたり）
export const HERO_IDLE: SpriteSheet = { src: heroIdleUrl, fw: 500, fh: 288, frames: 24, cols: 8, fps: 10 };
export const HERO_ATTACK: SpriteSheet = { src: heroAttackUrl, fw: 500, fh: 288, frames: 42, cols: 8, fps: 18 };
export const HERO_HIT_FRAME = 23;

// ボス（左向きのカタツムリ）：じっとしている → ためて左へビーム（ビームが出るのは 24 コマ目から 54 コマ目あたり）
export const BOSS_IDLE: SpriteSheet = { src: bossIdleUrl, fw: 512, fh: 288, frames: 36, cols: 7, fps: 10 };
export const BOSS_BEAM: SpriteSheet = { src: bossBeamUrl, fw: 512, fh: 288, frames: 61, cols: 7, fps: 22 };
export const BOSS_BEAM_FROM = 24;
export const BOSS_BEAM_TO = 54;

// ボスの止まった絵（クエストタブのカードに使う）
export const BOSS_STILL_URL = bossStillUrl;

// 戦闘が始まってから画像を読み込むと一瞬消えるので、ゲーム版を開いたら先に読んでおく
let preloaded = false;
export const preloadBattleSprites = () => {
  if (preloaded || typeof Image === 'undefined') return;
  preloaded = true;
  for (const s of [HERO_IDLE, HERO_ATTACK, BOSS_IDLE, BOSS_BEAM]) {
    const img = new Image();
    img.decoding = 'async';
    img.src = s.src;
  }
};
