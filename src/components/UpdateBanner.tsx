import { dismissUpdate, useUpdate } from '../lib/update';
import { useT } from '../lib/useLang';

// Shown when a new build is waiting. Tapping Update swaps in the new service worker and reloads.
export function UpdateBanner() {
  const t = useT();
  const apply = useUpdate();
  if (!apply) return null;
  return (
    <div className="card update" role="status" style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', margin: '0 16px 12px' }}>
      <span style={{ flex: 1 }}>{t.updateReady}</span>
      <button className="solid" onClick={() => void apply()}>{t.updateNow}</button>
      <button className="quiet" onClick={dismissUpdate}>{t.later}</button>
    </div>
  );
}
