import { useState } from 'react';
import type { Account, Subscription } from '../lib/types';
import { wipeAll } from '../lib/db';
import { useT } from '../lib/useLang';

const csvCell = (v: unknown) => {
  const s = v === undefined ? '' : String(v);
  // Stop spreadsheet formula injection: leading =, +, -, @, tab, CR, or any of them after spaces,
  // including the full-width forms some spreadsheet locales accept.
  const safe = /^[\s\u3000]*[=+\-@\t\r\uFF1D\uFF0B\uFF0D\uFF20|]/.test(s) ? `'${s}` : s;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

// Export and full delete: the user's rights to access and erase their data, on the device.
export function DataCard({ subs, accounts }: { subs: Subscription[]; accounts: Account[] }) {
  const t = useT();
  const [ask, setAsk] = useState(false);
  const [copied, setCopied] = useState(false);
  function exportCsv() {
    const head = ['name', 'amount', 'currency', 'amount_tzs', 'cycle', 'next_renewal', 'account', 'status', 'source'];
    const rows = subs.map((s) => [s.name, s.amount, s.currency, s.amountTzs, s.cycle, s.nextRenewal, accounts.find((a) => a.id === s.accountId)?.label, s.status, s.source]);
    const csv = [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\n');
    // The claude.ai preview blocks downloads, so there the CSV goes to the clipboard instead.
    if (import.meta.env.MODE === 'claude') {
      navigator.clipboard?.writeText(csv).then(() => setCopied(true), () => setCopied(false));
      return;
    }
    const blob = new Blob([csv], { type: 'text/csv' });
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: 'kata-subscriptions.csv' });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  return (
    <div className="card" style={{ display: 'grid', gap: 10 }}>
      <h3>{t.yourData}</h3>
      <div className="row">
        <button onClick={exportCsv} disabled={!subs.length}>{import.meta.env.MODE === 'claude' ? (copied ? t.copied : t.copyCsv) : t.exportCsv}</button>
        {!ask ? <button className="danger" onClick={() => setAsk(true)}>{t.deleteAll}</button> : null}
      </div>
      {ask && (
        <div className="found">
          <span>{t.deleteAsk}</span>
          <div className="row">
            <button className="danger" onClick={async () => { await wipeAll(); setAsk(false); }}>{t.deleteAll}</button>
            <button onClick={() => setAsk(false)}>{t.cancel}</button>
          </div>
        </div>
      )}
    </div>
  );
}
