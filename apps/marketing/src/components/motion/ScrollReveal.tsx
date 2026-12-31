/**
 * @file Route-aware scroll-triggered reveal manager using GSAP ScrollTrigger.
 * Animates only explicit `[data-reveal]` and `[data-reveal-group]` targets so headings never stay stuck hidden.
 */

import { useEffect } from 'react';
import { useLocation } from 'react-router';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

/**
 * @description Applies subtle GPU-only entrance motion to opted-in elements on each route transition.
 * @returns {null} Controller component.
 */
export function ScrollRevealManager(): null {
  const { pathname } = useLocation();

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }

    const ctx = gsap.context(() => {
      const reveals = document.querySelectorAll<HTMLElement>('[data-reveal]');
      reveals.forEach((el) => {
        gsap.fromTo(
          el,
          { opacity: 0, y: 20 },
          {
            opacity: 1,
            y: 0,
            duration: 0.6,
            ease: 'power2.out',
            clearProps: 'opacity,transform',
            scrollTrigger: {
              trigger: el,
              start: 'top 92%',
              once: true,
            },
          }
        );
      });

      const groups = document.querySelectorAll<HTMLElement>('[data-reveal-group]');
      groups.forEach((container) => {
        const items = Array.from(container.children) as HTMLElement[];
        if (items.length === 0) return;
        gsap.fromTo(
          items,
          { opacity: 0, y: 18 },
          {
            opacity: 1,
            y: 0,
            duration: 0.55,
            stagger: 0.06,
            ease: 'power2.out',
            clearProps: 'opacity,transform',
            scrollTrigger: {
              trigger: container,
              start: 'top 90%',
              once: true,
            },
          }
        );
      });
    });

    const rafId = requestAnimationFrame(() => ScrollTrigger.refresh());

    return () => {
      cancelAnimationFrame(rafId);
      ctx.revert();
    };
  }, [pathname]);

  return null;
}
