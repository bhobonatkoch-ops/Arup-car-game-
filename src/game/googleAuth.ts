/**
 * Real client-side Google Identity Services (OAuth 2.0) helper.
 * Never fakes authentication: if VITE_GOOGLE_CLIENT_ID is not configured,
 * it reports the exact missing configuration clearly while keeping offline play working.
 */

export interface GoogleAccountUser {
  sub: string;
  name: string;
  email: string;
  picture?: string;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (cfg: {
            client_id: string;
            callback: (res: { credential?: string }) => void;
            auto_select?: boolean;
            cancel_on_tap_outside?: boolean;
          }) => void;
          prompt: (
            cb?: (notification: {
              isNotDisplayed?: () => boolean;
              isSkippedMoment?: () => boolean;
              getNotDisplayedReason?: () => string;
              getSkippedReason?: () => string;
            }) => void
          ) => void;
          disableAutoSelect: () => void;
          renderButton: (parent: HTMLElement, options: Record<string, unknown>) => void;
        };
      };
    };
  }
}

const CLIENT_ID = (import.meta.env?.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim() || '';

export function isGoogleAuthConfigured(): boolean {
  return CLIENT_ID.length > 10 && CLIENT_ID.includes('.apps.googleusercontent.com');
}

export function getGoogleClientIdStatus(): string {
  if (!CLIENT_ID) {
    return 'Missing VITE_GOOGLE_CLIENT_ID environment variable.';
  }
  if (!CLIENT_ID.includes('.apps.googleusercontent.com')) {
    return 'VITE_GOOGLE_CLIENT_ID does not look like a valid Google OAuth Client ID.';
  }
  return 'Configured';
}

function decodeJwtPayload(jwt: string): GoogleAccountUser | null {
  try {
    const parts = jwt.split('.');
    if (parts.length < 2) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const json = atob(padded);
    const payload = JSON.parse(json) as {
      sub?: string;
      name?: string;
      email?: string;
      picture?: string;
    };
    if (!payload.sub || !payload.email) return null;
    return {
      sub: payload.sub,
      name: payload.name || payload.email.split('@')[0],
      email: payload.email,
      picture: payload.picture,
    };
  } catch {
    return null;
  }
}

let gisScriptPromise: Promise<void> | null = null;

function loadGisScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Browser environment required.'));
  }
  if (window.google?.accounts?.id) return Promise.resolve();
  if (gisScriptPromise) return gisScriptPromise;

  gisScriptPromise = new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gisScriptPromise = null;
      reject(new Error('Unable to load Google Sign-In script (offline or blocked).'));
    };
    document.head.appendChild(script);
  });
  return gisScriptPromise;
}

export async function signInWithGoogle(): Promise<GoogleAccountUser> {
  if (!isGoogleAuthConfigured()) {
    throw new Error(
      'Google Sign-In is not configured yet. Add VITE_GOOGLE_CLIENT_ID in your .env file (or AI Studio Secrets) with a Google Cloud OAuth 2.0 Web Client ID.'
    );
  }
  await loadGisScript();
  const gsi = window.google?.accounts?.id;
  if (!gsi) {
    throw new Error('Google Identity Services failed to initialize.');
  }

  return new Promise<GoogleAccountUser>((resolve, reject) => {
    let settled = false;
    gsi.initialize({
      client_id: CLIENT_ID,
      cancel_on_tap_outside: true,
      callback: (res) => {
        if (settled) return;
        settled = true;
        if (!res?.credential) {
          reject(new Error('Google Sign-In returned no credential token.'));
          return;
        }
        const user = decodeJwtPayload(res.credential);
        if (!user) {
          reject(new Error('Failed to decode Google account token.'));
          return;
        }
        resolve(user);
      },
    });

    gsi.prompt((notification) => {
      if (settled) return;
      if (notification.isNotDisplayed?.()) {
        settled = true;
        reject(
          new Error(
            `Google prompt could not be displayed (${notification.getNotDisplayedReason?.() || 'blocked'}). Allow third-party sign-in popups or verify authorized origins in Google Cloud Console.`
          )
        );
      } else if (notification.isSkippedMoment?.()) {
        settled = true;
        reject(
          new Error(
            `Google Sign-In was dismissed (${notification.getSkippedReason?.() || 'cancelled'}).`
          )
        );
      }
    });
  });
}

export function signOutFromGoogle(): void {
  try {
    window.google?.accounts?.id?.disableAutoSelect();
  } catch {
    // Safe offline ignore
  }
}
