// カード・持ち物の絵がわりのアイコン（工房のアイコンえらびもここから）
import React from 'react';
import {
  AlarmClock, Axe, BedDouble, Bomb, BookOpen, Brain, CalendarCheck, Coffee, Crosshair, Dices, Eye, Feather, Flame, Footprints, Gem, Hammer, HeartPulse, Layers, Library, Lightbulb, MessageSquareQuote, Milk, Moon, MoonStar,
  Music, NotebookPen, PenLine, Repeat, Rocket, Ruler, Shield, ShieldAlert, Snowflake, Sparkles, Star, Sunrise, Sword, Swords, Target, Timer, Trophy, Wind, Zap, type LucideIcon
} from 'lucide-react';

export const ICONS: Record<string, LucideIcon> = {
  Sword, Swords, Axe, Hammer, Zap, Flame, Bomb, Rocket, Target, Crosshair, Eye, Footprints, Dices, Repeat, MessageSquareQuote, Shield, ShieldAlert, NotebookPen, BookOpen, Library, Layers, PenLine, Ruler, Lightbulb, Brain,
  Timer, AlarmClock, CalendarCheck, Sunrise, Moon, MoonStar, BedDouble, Coffee, Milk, HeartPulse, Wind, Feather, Snowflake, Music, Sparkles, Star, Gem, Trophy
};
export const CardIcon: React.FC<{ name: string; size?: number; className?: string }> = ({ name, size = 20, className }) => {
  const I = ICONS[name] ?? Star;
  return <I size={size} className={className} aria-hidden />;
};
