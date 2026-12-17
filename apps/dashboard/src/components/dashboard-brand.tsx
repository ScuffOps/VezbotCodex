'use client';

import { useEffect, useState } from 'react';
import styles from './dashboard-brand.module.css';

export function DashboardBrand({ placement }: { placement: 'home' | 'login' | 'sidebar' }) {
  const [fez, setFez] = useState(false);

  useEffect(() => {
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let timer: number;
    function reset() {
      window.clearTimeout(timer);
      if (fez) setFez(false);
      else if (!motion.matches && !document.hidden) {
        timer = window.setTimeout(() => setFez(true), 90000 + Math.random() * 90000);
      }
    }
    if (fez) timer = window.setTimeout(reset, 2400);
    else reset();
    motion.addEventListener('change', reset);
    document.addEventListener('visibilitychange', reset);
    return () => {
      window.clearTimeout(timer);
      motion.removeEventListener('change', reset);
      document.removeEventListener('visibilitychange', reset);
    };
  }, [fez]);

  const sidebar = placement === 'sidebar';
  const Heading = sidebar ? 'h3' : 'h1';
  return (
    <div className={styles[placement]} data-fez={fez}>
      <button
        type="button"
        className={styles.avatar}
        aria-label="Toggle Fezbot’s hat"
        aria-pressed={fez}
        onClick={() => setFez(!fez)}
      />
      <div>
        <Heading className="font-bold">
          <span className="sr-only">{placement === 'login' && 'Sign in to '}VezbotsU⏖U</span>
          <span aria-hidden="true">
            {placement === 'login' && 'Sign in to '}
            <span className={styles.name}>{fez ? 'Fezbot' : 'VezbotsU⏖U'}</span>
          </span>
        </Heading>
        {sidebar && <p className="text-xs text-muted">Control plane</p>}
      </div>
    </div>
  );
}
