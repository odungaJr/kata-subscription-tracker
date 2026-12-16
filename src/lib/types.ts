export type Cycle = 'weekly' | 'monthly' | 'quarterly' | 'yearly';
export type Rail = 'card' | 'mpesa' | 'mixx' | 'airtel' | 'store' | 'bank';
export type Status = 'active' | 'review' | 'cut';
export type Currency = 'TZS' | 'USD' | 'KES' | 'UGX' | 'EUR' | 'GBP';

export interface Account {
  id: string;
  label: string; // e.g. "CRDB Visa" or "M-Pesa line"; never a full card number
  rail: Rail;
  last4?: string;
}

export interface Subscription {
  id: string;
  name: string;
  presetId?: string;
  amount: number; // in `currency`
  currency: Currency;
  amountTzs: number; // what the user actually pays in TZS per cycle, fees included
  cycle: Cycle;
  nextRenewal: string; // YYYY-MM-DD, local date
  accountId?: string;
  rail: Rail;
  status: Status;
  trialEndsOn?: string;
  cutAt?: string;
  cancelConfirmed?: boolean;
  source: 'manual' | 'mpesa' | 'bank' | 'sample' | 'email';
  merchantKey?: string; // set when found in a statement, used to match later imports
  createdAt: string;
}

export interface Transaction {
  ref: string;
  date: string; // YYYY-MM-DD
  details: string;
  amount: number; // positive number
  direction: 'out' | 'in';
  balance?: number;
}

export type CancelRoute =
  | { kind: 'link'; url: string; note?: string }
  | { kind: 'steps'; steps: string[]; url?: string }
  | { kind: 'stop'; note: string }
  | { kind: 'message'; note?: string };

export interface Preset {
  id: string;
  name: string;
  category: 'tv' | 'music' | 'storage' | 'software' | 'internet' | 'learning' | 'other';
  rail: Rail;
  cycle: Cycle;
  route: CancelRoute;
  lastChecked: string | null; // date a person verified the route; null = not yet checked
}
