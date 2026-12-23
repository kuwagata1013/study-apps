// 計測中は、ブラウザのタブの名前に時間を出す（ほかのタブを見ていても、動いていることに気づけるように）
import { useEffect, useRef } from 'react';

export const useTimerTitle = (active: boolean, time: string) => {
  const base = useRef(document.title);
  useEffect(() => {
    document.title = active ? `計測中 ${time}` : base.current;
  }, [active, time]);
  useEffect(() => {
    const original = base.current;
    return () => {
      document.title = original;
    };
  }, []);
};
