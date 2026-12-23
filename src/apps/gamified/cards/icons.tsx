// カード・持ち物の絵：アイコンを粗いドットに直して、版画のように刷る（工房のアイコンえらびもここから）
import React, { useEffect, useRef, useState } from 'react';
import {
  AlarmClock, Axe, BedDouble, Bomb, BookOpen, Brain, CalendarCheck, Coffee, Crosshair, Dices, Eye, Feather, Flame, Footprints, Gem, Hammer, HeartPulse, Layers, Library, Lightbulb, MessageSquareQuote, Milk, Moon, MoonStar,
  Music, NotebookPen, PenLine, Repeat, Rocket, Ruler, Shield, ShieldAlert, Snowflake, Sparkles, Star, Sunrise, Sword, Swords, Target, Timer, Trophy, Wind, Zap, type LucideIcon
} from 'lucide-react';

export const ICONS: Record<string, LucideIcon> = {
  Sword, Swords, Axe, Hammer, Zap, Flame, Bomb, Rocket, Target, Crosshair, Eye, Footprints, Dices, Repeat, MessageSquareQuote, Shield, ShieldAlert, NotebookPen, BookOpen, Library, Layers, PenLine, Ruler, Lightbulb, Brain,
  Timer, AlarmClock, CalendarCheck, Sunrise, Moon, MoonStar, BedDouble, Coffee, Milk, HeartPulse, Wind, Feather, Snowflake, Music, Sparkles, Star, Gem, Trophy
};
const GRID = 26;
const cache = new Map<string, string>();

export const PixelIcon: React.FC<{ name: string; className?: string }> = ({ name, className }) => {
  const key = ICONS[name] ? name : 'Star';
  const [made, setMade] = useState<{ key: string; src: string } | null>(null);
  const box = useRef<HTMLSpanElement>(null);
  const src = cache.get(key) ?? (made?.key === key ? made.src : '');
  useEffect(() => {
    if (cache.has(key)) return;
    const svg = box.current?.querySelector('svg');
    if (!svg) return;
    const plain = svg.cloneNode(true) as SVGElement;
    plain.removeAttribute('style'); // 画面で隠すための指定まで写さない
    let off = false;
    const im = new Image();
    im.onload = () => {
      const c = document.createElement('canvas');
      c.width = c.height = GRID;
      const g = c.getContext('2d')!;
      g.drawImage(im, 1, 0, GRID - 2, GRID - 2);
      const a = g.getImageData(0, 0, GRID, GRID);
      const on = Array.from({ length: GRID * GRID }, (_, i) => a.data[i * 4 + 3] > 96);
      // 明るい線と、その右下の影の2色だけで刷る
      for (let i = 0; i < on.length; i++) {
        const shade = !on[i] && ((i % GRID > 0 && i >= GRID && on[i - GRID - 1]) || (i >= GRID && on[i - GRID]));
        a.data.set(on[i] ? [244, 224, 176, 255] : shade ? [20, 10, 8, 170] : [0, 0, 0, 0], i * 4);
      }
      g.putImageData(a, 0, 0);
      cache.set(key, c.toDataURL());
      if (!off) setMade({ key, src: cache.get(key)! });
    };
    im.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(plain))}`;
    return () => {
      off = true;
    };
  }, [key]);
  const I = ICONS[key];
  return (
    <span ref={box} className={className} aria-hidden>
      {src ? <img src={src} alt="" draggable={false} style={{ width: '100%', height: '100%', imageRendering: 'pixelated' }} /> : <I color="#000000" width={96} height={96} strokeWidth={2.2} style={{ width: '100%', height: '100%', opacity: 0 }} />}
    </span>
  );
};
