// キャラ1体を、動きのデータ（Step の並び）どおりに動かす。ゲームと工房で共通
import React, { useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { motionOf, type Character, type MotionName, type PoseName, type Step } from './characters';

export interface ActorHandle {
  // hit の瞬間に onHit。終わると解決する（新しい動きで割りこまれたときも解決する）
  play: (motion: MotionName | Step[], opts?: { onHit?: () => void; speed?: number; hold?: boolean; onStep?: (i: number) => void }) => Promise<void>;
  reset: () => void;
}

const SPARKS = Array.from({ length: 10 }, (_, i) => {
  const a = (i / 10) * Math.PI * 2;
  return { dx: Math.cos(a) * 60, dy: Math.sin(a) * 44 };
});

export const ActorView: React.FC<{
  ref?: React.Ref<ActorHandle>;
  character: Character;
  side: 'left' | 'right'; // 左の人は右へ、右の人は左へ進む
  at: number; // 体のまん中の位置（場面の幅の%）
  hue?: number;
  scale?: number;
  dizzy?: boolean;
  still?: Step | null; // 工房：この形で止めて見せる
}> = ({ ref, character: c, side, at, hue = 0, scale = 1, dizzy, still }) => {
  const [cur, setCur] = useState<{ s: Step | null; speed: number; key: number }>({ s: null, speed: 1, key: 0 });
  const token = useRef(0);
  const latest = useRef(c);
  useEffect(() => {
    latest.current = c;
  }, [c]);
  useEffect(
    () => () => {
      token.current++;
    },
    []
  );
  const reset = useCallback(() => {
    token.current++;
    setCur((p) => ({ s: null, speed: 1, key: p.key + 1 }));
  }, []);
  useImperativeHandle(
    ref,
    () => ({
      reset,
      play: async (motion, opts = {}) => {
        const me = ++token.current;
        const steps = Array.isArray(motion) ? motion : motionOf(latest.current, motion);
        const speed = opts.speed ?? 1;
        let done = false;
        for (let i = 0; i < steps.length; i++) {
          if (token.current !== me) break;
          const s = steps[i];
          opts.onStep?.(i);
          setCur((p) => ({ s, speed, key: p.key + 1 }));
          if (s.hit && !done) {
            done = true;
            // 動きの途中で当たって見えるように、少しだけ遅らせる
            await new Promise((r) => setTimeout(r, Math.min(90, s.ms * 0.5) / speed));
            opts.onHit?.();
            await new Promise((r) => setTimeout(r, Math.max(0, s.ms - Math.min(90, s.ms * 0.5)) / speed));
          } else await new Promise((r) => setTimeout(r, s.ms / speed));
        }
        // 当たる瞬間を決めていない動きでも、必ず結果が出るように
        if (!done) opts.onHit?.();
        if (token.current === me && !opts.hold && !(typeof motion === 'string' && motion === 'down')) setCur((p) => ({ s: null, speed, key: p.key + 1 }));
      }
    }),
    [reset]
  );

  const s = still ?? cur.s;
  const pose: PoseName = s?.pose ?? 'ready';
  const frame = c.poses[pose] ?? c.poses.ready ?? 0;
  const dir = side === 'left' ? 1 : -1;
  const flip = (c.facing === 'right') !== (side === 'left');
  const dot = `calc(${c.dot * scale}px * var(--u, 1))`;
  const px = (n: number) => `calc(${n} * ${dot})`;
  const body = flip ? c.fw - c.bodyX : c.bodyX;
  const transform = s ? `translate(${s.x * dir}cqw, calc(${-s.y} * ${dot})) rotate(${s.rot * dir}deg) scale(${s.sx}, ${s.sy})` : 'translate(0cqw, 0px)';
  const ms = still ? 0 : (s?.ms ?? 160) / cur.speed;
  const box: React.CSSProperties = { width: px(c.fw), height: px(c.fh), left: `calc(${at}cqw - ${px(body)})`, transformOrigin: `${px(body)} 100%`, transform, opacity: s?.o ?? 1 };
  const art: React.CSSProperties = {
    backgroundImage: `url("${c.src}")`, backgroundRepeat: 'no-repeat', backgroundSize: `${c.frames * 100}% 100%`, backgroundPosition: c.frames > 1 ? `${(frame / (c.frames - 1)) * 100}% 0` : '0 0',
    transform: flip ? 'scaleX(-1)' : undefined, imageRendering: 'pixelated', filter: hue ? `hue-rotate(${hue}deg)` : undefined
  };
  const mx = flip ? 1 - c.mouthX : c.mouthX;
  return (
    <>
      {[3, 2, 1].map((n) => (
        <div key={n} className="cb-actor" style={{ ...box, opacity: s?.ghost ? 0.5 / n : 0, transition: `transform ${ms + n * 70}ms ease-out, opacity ${s?.ghost ? 40 : 160}ms` }} aria-hidden>
          <div className="w-full h-full cb-ghost" style={art} />
        </div>
      ))}
      <div className="cb-actor" style={{ ...box, transition: ms ? `transform ${ms}ms cubic-bezier(0.3, 0.1, 0.4, 1), opacity ${ms}ms` : 'none' }} aria-hidden>
        <span className="cb-ground" style={{ left: `calc(${px(body)} - ${px(c.fh * 0.4)})`, width: px(c.fh * 0.8) }} />
        <div className={`w-full h-full ${s ? '' : 'cb-breathe'} ${s?.shake ? 'cb-tremble' : ''} ${s?.flash ? 'cb-flash' : ''}`} style={{ transformOrigin: `${px(body)} 100%` }}>
          <div className="w-full h-full" style={art} />
        </div>
        {dizzy && <span className="cb-dizzy" style={{ left: px(body) }}>💫</span>}
        {s && s.fx !== 'none' && (
          <div key={cur.key} className="absolute" style={{ left: `${mx * 100}%`, top: `${c.mouthY * 100}%`, transform: dir === 1 ? 'scaleX(-1)' : undefined }}>
            {s.fx === 'charge' && (
              <>
                {SPARKS.map((k, i) => (
                  <span key={i} className="bt-charge" style={{ '--dx': `${k.dx}px`, '--dy': `${k.dy}px`, width: 4, height: 4, animationDelay: `${(i % 5) * 0.1}s` } as React.CSSProperties} />
                ))}
                <span className="bt-charge-orb" style={{ animationDuration: `${s.ms / cur.speed}ms` }} />
              </>
            )}
            {s.fx === 'beam' && (
              <div className="bt-beam cb-beam">
                <span className="bt-beam-glow" />
                <span className="bt-beam-core" />
                <span className="bt-beam-hit" />
              </div>
            )}
          </div>
        )}
        {s && (s.fx === 'slash' || s.fx === 'burst') && (
          <div key={`h${cur.key}`} className="absolute" style={{ left: `calc(${px(body)} + ${dir * 24}cqw)`, bottom: '38%', transform: dir === 1 ? undefined : 'scaleX(-1)' }}>
            {s.fx === 'slash' && (
              <svg className="bt-slash absolute -left-[70px] -top-[80px]" width="150" height="150" viewBox="0 0 150 150">
                <path className="bt-slash-glow" pathLength={100} d="M20 18 Q 140 40 118 134" />
                <path className="bt-slash-core" pathLength={100} d="M20 18 Q 140 40 118 134" />
              </svg>
            )}
            {SPARKS.map((k, i) => (
              <span key={i} className="bt-spark" style={{ '--dx': `${k.dx * 1.3}px`, '--dy': `${k.dy * 1.3}px`, width: 5, height: 5 } as React.CSSProperties} />
            ))}
          </div>
        )}
      </div>
    </>
  );
};
