/**
 * @file Floating scroll-to-top button matching the Finview rounded square button.
 * Appears when user scrolls down and smoothly returns to the top of the page.
 */

import React, { useState, useEffect } from 'react';
import { ChevronsUp } from 'lucide-react';

/**
 * @description Floating scroll-to-top button styled like the Finview floating widget.
 * @returns {React.ReactElement | null} Scroll-to-top button.
 */
export function ScrollUpButton(): React.ReactElement | null {
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    const toggleVisibility = () => {
      if (window.scrollY > 300) {
        setIsVisible(true);
      } else {
        setIsVisible(false);
      }
    };

    window.addEventListener('scroll', toggleVisibility, { passive: true });
    return () => window.removeEventListener('scroll', toggleVisibility);
  }, []);

  const scrollToTop = () => {
    window.scrollTo({
      top: 0,
      behavior: 'smooth',
    });
  };

  if (!isVisible) {
    return null;
  }

  return (
    <button
      type="button"
      onClick={scrollToTop}
      aria-label="Scroll to top of page"
      className="fixed right-6 bottom-6 z-50 flex transform items-center justify-center rounded-xl border border-verdigris-lift/40 bg-verdigris text-flour shadow-xl transition-all duration-300 hover:-translate-y-1 hover:bg-verdigris-lift hover:shadow-2xl focus:ring-2 focus:ring-verdigris focus:ring-offset-2 focus:outline-none sm:size-12 size-11"
    >
      <ChevronsUp className="sm:size-6 size-5" strokeWidth={2.5} />
    </button>
  );
}
