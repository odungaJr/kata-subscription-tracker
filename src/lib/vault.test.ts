import { describe, expect, it } from 'vitest';
import { blindKey, createVault, KDF_ITERATIONS, openVault, passcodeProblem, rewrapVault, seal, unseal, WrongPasscode } from './vault';

const FAST = 1000; // test speed only; real vaults use KDF_ITERATIONS

describe('vault (security #2: encryption at rest)', () => {
  it('uses 600,000 PBKDF2 rounds by default', async () => {
    expect(KDF_ITERATIONS).toBe(600_000);
    const { row } = await createVault('correct horse');
    expect(row.iterations).toBe(600_000);
  });

  it('opens with the right passcode only', async () => {
    const { row, keys } = await createVault('correct horse', FAST);
    const box = await seal(keys, 'subscriptions:a', { name: 'Netflix' });
    const again = await openVault(row, 'correct horse');
    expect(await unseal(again, 'subscriptions:a', box)).toEqual({ name: 'Netflix' });
    await expect(openVault(row, 'correct hors')).rejects.toBeInstanceOf(WrongPasscode);
  });

  it('stores no plaintext and binds each row to its slot', async () => {
    const { keys } = await createVault('pass-word', FAST);
    const box = await seal(keys, 'subscriptions:a', { name: 'Netflix', amount: 32000 });
    const bytes = String.fromCharCode(...box.ct);
    expect(bytes).not.toContain('Netflix');
    expect(bytes).not.toContain('32000');
    await expect(unseal(keys, 'subscriptions:b', box)).rejects.toMatchObject({ name: 'OperationError' }); // swapped into another row
  });

  it('changing the passcode keeps the data key', async () => {
    const { row, keys } = await createVault('first-pass', FAST);
    const box = await seal(keys, 's:1', 42);
    const row2 = await rewrapVault(row, 'first-pass', 'second-pass');
    await expect(openVault(row2, 'first-pass')).rejects.toBeInstanceOf(WrongPasscode);
    expect(await unseal(await openVault(row2, 'second-pass'), 's:1', box)).toBe(42);
    await expect(rewrapVault(row, 'nope-nope', 'x')).rejects.toBeInstanceOf(WrongPasscode);
  });

  it('blind keys are stable within a vault and differ between vaults', async () => {
    const a = (await createVault('pass-one', FAST)).keys;
    const b = (await createVault('pass-one', FAST)).keys;
    expect(await blindKey(a, 'dstv')).toBe(await blindKey(a, 'dstv'));
    expect(await blindKey(a, 'dstv')).not.toBe(await blindKey(b, 'dstv'));
    expect(await blindKey(a, 'dstv')).toMatch(/^[0-9a-f]{64}$/);
  });

  it('gives passcode advice', () => {
    expect(passcodeProblem('12345')).toBe('short');
    expect(passcodeProblem('123456')).toBe('weak');
    expect(passcodeProblem('12345678')).toBeUndefined();
    expect(passcodeProblem('kata12')).toBeUndefined();
  });
});
