import Constants from 'expo-constants';

// The app is a shell around the website, so the only setting it needs is where the website lives.
const extra = (Constants.expoConfig?.extra ?? {}) as Record<string, unknown>;

export const CONFIG = {
  siteUrl: String(extra.siteUrl ?? 'https://joinlocalscout.com/'),
  version: String(Constants.expoConfig?.version ?? '0.3.0'),
};

// Hosts that open inside the app. The website itself, Stripe's checkout and billing pages, and Supabase sign-in
// all stay in the app so a member pays and signs in without leaving it. Every other link opens in the phone's browser
// (restaurant websites, maps) or its own app (phone calls, email, texts).
const IN_APP_HOSTS = [/(^|\.)joinlocalscout\.com$/i, /(^|\.)stripe\.com$/i, /(^|\.)supabase\.co$/i];
export const opensInApp = (url: string) => {
  const m = /^https:\/\/([^/:?#]+)/i.exec(url);
  return !!m && IN_APP_HOSTS.some((re) => re.test(m[1]));
};
