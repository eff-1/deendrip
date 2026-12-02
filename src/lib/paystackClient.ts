'use client';

interface PaystackV2Callbacks {
  onSuccess?: (transaction: { reference: string; status?: string; message?: string }) => void;
  onCancel?: () => void;
  onError?: (error: { message?: string }) => void;
}

interface PaystackPopV2Constructor {
  new (): {
    resumeTransaction: (accessCode: string, callbacks?: PaystackV2Callbacks) => void;
  };
}

let scriptPromise: Promise<boolean> | null = null;

/**
 * Ensures Paystack Inline V2 (`https://js.paystack.co/v2/inline.js`) is loaded
 * so transactions initialized securely on the backend (`accessCode`) always open
 * inside Deen Drip as an embedded modal overlay without leaving the page.
 */
export function ensurePaystackInlineV2(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);

  const win = window as unknown as { PaystackPop?: PaystackPopV2Constructor };
  if (typeof win.PaystackPop === 'function') {
    return Promise.resolve(true);
  }

  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise<boolean>(resolve => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://js.paystack.co/v2/inline.js"]'
    );

    const finish = (ok: boolean) => {
      if (!ok) scriptPromise = null;
      resolve(ok);
    };

    const timeout = window.setTimeout(() => finish(false), 7000);

    if (existing) {
      existing.addEventListener('load', () => {
        window.clearTimeout(timeout);
        finish(true);
      });
      existing.addEventListener('error', () => {
        window.clearTimeout(timeout);
        finish(false);
      });
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://js.paystack.co/v2/inline.js';
    script.async = true;
    script.onload = () => {
      window.clearTimeout(timeout);
      finish(true);
    };
    script.onerror = () => {
      window.clearTimeout(timeout);
      finish(false);
    };
    document.head.appendChild(script);
  });

  return scriptPromise;
}

/**
 * Opens Paystack's inline checkout overlay directly inside Deen Drip using a server-issued `accessCode`.
 * Falls back to `authorizationUrl` only if `js.paystack.co` is blocked by the user's network.
 */
export async function launchPaystackInDeenDrip(params: {
  accessCode?: string | null;
  authorizationUrl: string;
  onOpened?: () => void;
  onSuccess: (reference: string) => void;
  onCancel: () => void;
  onError?: (message: string) => void;
}): Promise<void> {
  if (params.accessCode) {
    const loaded = await ensurePaystackInlineV2();
    const win = window as unknown as { PaystackPop?: PaystackPopV2Constructor };

    if (loaded && typeof win.PaystackPop === 'function') {
      try {
        const popup = new win.PaystackPop();
        popup.resumeTransaction(params.accessCode, {
          onSuccess: tx => {
            params.onSuccess(tx?.reference || '');
          },
          onCancel: () => {
            params.onCancel();
          },
          onError: err => {
            if (params.onError) {
              params.onError(err?.message || 'Paystack checkout encountered an error.');
            } else {
              params.onCancel();
            }
          },
        });
        if (params.onOpened) params.onOpened();
        return;
      } catch {
        // Fall through to hosted URL if constructor signature fails
      }
    }
  }

  window.location.href = params.authorizationUrl;
}
