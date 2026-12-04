import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';

/**
 * `?at=<name>` scrolls to the section whose `id`, `data-gym` or `data-demo` is that name. The hash
 * router owns `#`, so this stands in for an anchor. Charts above the section draw late and move it,
 * so the scroll repeats for a moment, until the reader scrolls themselves.
 */
export function useScrollToAt() {
  const [params] = useSearchParams();
  const at = params.get('at');
  useEffect(() => {
    if (!at) return;
    const name = CSS.escape(at);
    const selector = `[id="${name}"], [data-gym="${name}"], [data-demo="${name}"]`;
    const go = () => {
      const target = document.querySelector(selector);
      if (!target) return;
      const header = document.querySelector('.dev-header')?.getBoundingClientRect().height ?? 0;
      window.scrollTo({ top: target.getBoundingClientRect().top + window.scrollY - header - 12 });
    };
    const timers = [0, 250, 700, 1500, 2500].map((ms) => window.setTimeout(go, ms));
    const stop = () => timers.forEach((t) => window.clearTimeout(t));
    window.addEventListener('wheel', stop, { once: true, passive: true });
    window.addEventListener('touchmove', stop, { once: true, passive: true });
    window.addEventListener('keydown', stop, { once: true });
    return () => {
      stop();
      window.removeEventListener('wheel', stop);
      window.removeEventListener('touchmove', stop);
      window.removeEventListener('keydown', stop);
    };
  }, [at]);
}
