'use client';

function triggerBounce(el: HTMLElement | null) {
  if (!el) return;
  el.classList.remove('dd-error-bounce');
  // Force reflow so repeated button clicks always replay the bounce cue
  void el.offsetWidth;
  el.classList.add('dd-error-bounce');
}

/**
 * Smoothly scrolls to the first invalid form input in visual top-to-bottom order,
 * focuses it, and plays a crisp bounce cue so users never wonder why submit didn't proceed.
 */
export function scrollToFirstFieldError(
  errors: Record<string, string>,
  orderedPairs: Array<[errorKey: string, domId: string]>,
  scopeEl?: HTMLElement | null
): void {
  if (typeof window === 'undefined') return;

  window.requestAnimationFrame(() => {
    for (const [errKey, domId] of orderedPairs) {
      if (errors[errKey]) {
        const inputEl = document.getElementById(domId);
        if (inputEl) {
          inputEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
          try {
            inputEl.focus({ preventScroll: true });
          } catch {
            inputEl.focus();
          }
          triggerBounce(inputEl.parentElement || inputEl);
          return;
        }
      }
    }

    scrollToAlertBanner(scopeEl);
  });
}

/**
 * Smoothly scrolls the form or modal up to the visible `[role="alert"]` error banner
 * and plays a subtle bounce cue whenever an API or form error occurs.
 */
export function scrollToAlertBanner(scopeEl?: HTMLElement | null): void {
  if (typeof window === 'undefined') return;

  window.requestAnimationFrame(() => {
    const root: ParentNode = scopeEl || document;
    const alertEl = root.querySelector<HTMLElement>('[role="alert"]');
    if (alertEl) {
      alertEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      triggerBounce(alertEl);
    } else if (scopeEl) {
      scopeEl.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  });
}
