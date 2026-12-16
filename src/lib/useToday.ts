import { useEffect, useState } from 'react';
import { today } from './dates';

// The date the screens count from. It is read again when Kata comes back to the front and just
// after midnight, so a phone left open overnight does not keep showing yesterday's renewals.
export function useToday(): string {
  const [day, setDay] = useState(today);
  useEffect(() => {
    const check = () => setDay(today());
    const untilMidnight = () => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1).getTime() - n.getTime() + 1000; };
    let timer = setTimeout(function tick() { check(); timer = setTimeout(tick, untilMidnight()); }, untilMidnight());
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', check); window.removeEventListener('focus', check); };
  }, []);
  return day;
}
