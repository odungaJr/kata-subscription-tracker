import type { Preset } from './types';
import { foldLookalikes } from './lookalike';

// Cancel routes are drafts until a person checks each one and sets lastChecked.
// Prices are left out on purpose: they change often and the user enters what they pay.
const store = (id: string, name: string, category: Preset['category'], which: 'apple' | 'google'): Preset => ({
  id, name, category, rail: 'store', cycle: 'monthly', lastChecked: null,
  route: which === 'apple'
    ? { kind: 'link', url: 'https://apps.apple.com/account/subscriptions', note: 'Cancel from Apple’s own subscription page.' }
    : { kind: 'link', url: 'https://play.google.com/store/account/subscriptions', note: 'Cancel from Google Play’s subscription page.' },
});
const prepaid = (id: string, name: string): Preset => ({
  id, name, category: 'tv', rail: 'mpesa', cycle: 'monthly', lastChecked: null,
  route: { kind: 'stop', note: 'This is a prepaid package you top up yourself, so nothing renews on its own. Skip the next payment and it lapses.' },
});
const bundle = (id: string, name: string, rail: Preset['rail']): Preset => ({
  id, name, category: 'internet', rail, cycle: 'monthly', lastChecked: null,
  route: { kind: 'stop', note: 'If auto-renew is on, turn it off in the operator’s bundle menu or app before the next renewal.' },
});
const steps = (id: string, name: string, category: Preset['category'], s: string[], url?: string): Preset => ({
  id, name, category, rail: 'card', cycle: 'monthly', lastChecked: null, route: { kind: 'steps', steps: s, url },
});
const message = (id: string, name: string, category: Preset['category'], rail: Preset['rail']): Preset => ({
  id, name, category, rail, cycle: 'monthly', lastChecked: null, route: { kind: 'message' },
});

export const PRESETS: Preset[] = [
  steps('netflix', 'Netflix', 'tv', ['Sign in on netflix.com', 'Open Account, then Cancel membership', 'Keep the confirmation email'], 'https://www.netflix.com/cancelplan'),
  steps('spotify', 'Spotify Premium', 'music', ['Sign in on spotify.com', 'Open Manage your plan, then Cancel Premium'], 'https://www.spotify.com/account/'),
  steps('youtube', 'YouTube Premium', 'tv', ['Open YouTube paid memberships', 'Choose Deactivate or Cancel'], 'https://www.youtube.com/paid_memberships'),
  steps('showmax', 'Showmax', 'tv', ['Sign in on the Showmax website', 'Open My account, then Cancel subscription']),
  steps('prime', 'Prime Video', 'tv', ['Sign in to Prime Video', 'Open Account and settings, then Your membership', 'End membership']),
  store('apple-music', 'Apple Music', 'music', 'apple'),
  store('icloud', 'iCloud+', 'storage', 'apple'),
  store('apple-tv', 'Apple TV+', 'tv', 'apple'),
  store('google-one', 'Google One', 'storage', 'google'),
  steps('chatgpt', 'ChatGPT Plus', 'software', ['Open Settings, then Account or Subscription', 'Choose Cancel plan', 'Access lasts to the end of the period']),
  steps('claude', 'Claude Pro', 'software', ['Open Settings, then Billing', 'Choose Cancel plan']),
  steps('m365', 'Microsoft 365', 'software', ['Sign in to your Microsoft account', 'Open Services and subscriptions', 'Choose Cancel subscription'], 'https://account.microsoft.com/services'),
  steps('canva', 'Canva Pro', 'software', ['Open Settings, then Billing and plans', 'Cancel before a trial ends to avoid the first charge']),
  steps('adobe', 'Adobe Creative Cloud', 'software', ['Sign in to your Adobe account', 'Open Plans, then Manage plan', 'Check the early-cancellation fee before you confirm'], 'https://account.adobe.com/plans'),
  steps('linkedin', 'LinkedIn Premium', 'software', ['Open Settings, then Account preferences', 'Open Premium subscription settings', 'Choose Cancel subscription']),
  steps('dropbox', 'Dropbox', 'storage', ['Sign in on dropbox.com', 'Open Settings, then Plan', 'Choose Cancel plan']),
  steps('zoom', 'Zoom', 'software', ['Sign in on zoom.us', 'Open Account management, then Plans and billing', 'Cancel the plan']),
  steps('notion', 'Notion', 'software', ['Open Settings, then Billing', 'Change plan to Free']),
  steps('duolingo', 'Duolingo Super', 'learning', ['If you pay through Apple or Google, cancel in that store', 'Otherwise open Settings, then Subscription']),
  prepaid('dstv', 'DStv'),
  prepaid('azam', 'Azam TV'),
  prepaid('startimes', 'StarTimes'),
  message('zuku', 'Zuku Fibre', 'internet', 'mpesa'),
  message('ttcl', 'TTCL Fibre', 'internet', 'mpesa'),
  bundle('vodacom', 'Vodacom bundle', 'mpesa'),
  bundle('airtel', 'Airtel bundle', 'airtel'),
  bundle('yas', 'Yas bundle', 'mixx'),
  bundle('halotel', 'Halotel bundle', 'mpesa'),
  message('gym', 'Gym membership', 'other', 'mpesa'),
];

export const presetById = (id?: string) => PRESETS.find((p) => p.id === id);

// Match a statement merchant to a preset so imports pick up the right cancel route.
export function matchPreset(text: string): Preset | undefined {
  const t = foldLookalikes(text).toLowerCase();
  const aliases: Record<string, string[]> = {
    dstv: ['dstv', 'multichoice'], azam: ['azam'], startimes: ['startimes', 'star times'], zuku: ['zuku'],
    ttcl: ['ttcl'], netflix: ['netflix'], spotify: ['spotify'], showmax: ['showmax'], icloud: ['icloud', 'apple.com/bill'],
    'google-one': ['google one', 'google storage'], chatgpt: ['openai', 'chatgpt'], canva: ['canva'],
    // Not bare "microsoft": Xbox, Azure and Microsoft Store charges say that too.
    m365: ['microsoft 365', 'microsoft365', 'microsoft*365', 'office 365', 'office365'],
    youtube: ['youtube premium', 'youtube music'], prime: ['prime video', 'amazon prime'], 'apple-music': ['apple music'],
    'apple-tv': ['apple tv'], claude: ['anthropic', 'claude pro'], adobe: ['adobe'], linkedin: ['linkedin premium'],
    dropbox: ['dropbox'], zoom: ['zoom.us', 'zoom workplace', 'zoom pro'], notion: ['notion'], duolingo: ['duolingo'],
  };
  // An alias must start a word ("Tazama" is not Azam TV), so run-together statement names like AZAMTV still match.
  // Aliases that begin common English words must also end one ("canvas" is not Canva).
  const whole = new Set(['canva', 'notion']);
  const word = (w: string) => new RegExp(`(^|[^a-z0-9])${w.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}${whole.has(w) ? '($|[^a-z0-9])' : ''}`);
  for (const [id, words] of Object.entries(aliases)) if (words.some((w) => word(w).test(t))) return presetById(id);
  return undefined;
}

export function draftCancelMessage(name: string, lang: 'en' | 'sw'): string {
  return lang === 'sw'
    ? `Habari,\n\nNaomba kusitisha huduma ya ${name} kuanzia mwisho wa kipindi hiki cha malipo. Tafadhali nithibitishie kwa maandishi kwamba hakuna malipo zaidi yatakayokatwa.\n\nAsante.`
    : `Hello,\n\nPlease cancel my ${name} subscription from the end of the current billing period, and confirm in writing that no further payments will be taken.\n\nThank you.`;
}
