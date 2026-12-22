/**
 * @file Tracks open modals so only the top one reacts to Escape, the page stays locked until the
 * last one closes, and the app behind them is hidden from assistive technology.
 */

const stack: symbol[] = [];
let previousOverflow = '';
let previousPadding = '';
const APP_ROOT_ID = 'root';

function appRoot(): HTMLElement | null {
  return typeof document === 'undefined' ? null : document.getElementById(APP_ROOT_ID);
}

function lock() {
  const { body } = document;
  previousOverflow = body.style.overflow;
  previousPadding = body.style.paddingRight;
  const scrollbar = window.innerWidth - document.documentElement.clientWidth;
  if (scrollbar > 0) body.style.paddingRight = `${scrollbar}px`;
  body.style.overflow = 'hidden';
  appRoot()?.setAttribute('inert', '');
}

function unlock() {
  document.body.style.overflow = previousOverflow;
  document.body.style.paddingRight = previousPadding;
  appRoot()?.removeAttribute('inert');
}

/** @description Registers an open modal. Locks the page when it is the first. @returns Its id. */
export function pushModal(): symbol {
  const id = Symbol('modal');
  if (stack.length === 0) lock();
  stack.push(id);
  return id;
}

/** @description Removes a modal from the stack. Unlocks the page when none is left. */
export function popModal(id: symbol): void {
  const index = stack.indexOf(id);
  if (index === -1) return;
  stack.splice(index, 1);
  if (stack.length === 0) unlock();
}

/** @description True when `id` is the top-most open modal. */
export function isTopModal(id: symbol): boolean {
  return stack[stack.length - 1] === id;
}
