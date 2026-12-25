'use client';

import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
import { site } from '@/data/site';

let last = '';

/** Counts a visit to each page on the live address: which page, where from and how wide the screen is. No cookies. */
export default function Counter() {
  const path = usePathname();
  useEffect(() => {
    if (!site.counter || location.hostname !== new URL(site.url).hostname) return;
    const timer = setTimeout(() => {
      const visit = new URLSearchParams({ p: path, t: document.title, s: String(screen.width), r: last || document.referrer, rnd: Math.random().toString(36).slice(2, 7) });
      navigator.sendBeacon(`https://${site.counter}.goatcounter.com/count?${visit}`);
      last = site.url + path;
    }, 1000);
    return () => clearTimeout(timer);
  }, [path]);
  return null;
}
