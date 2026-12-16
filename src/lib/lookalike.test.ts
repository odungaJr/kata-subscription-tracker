import { describe, expect, it } from 'vitest';
import { foldLookalikes, mixedScript } from './lookalike';
import { matchPreset, PRESETS } from './presets';
import { merchantKey } from './recurrence';

describe('look-alike letters (security R4)', () => {
  const fake = 'Nеtflix'; // Cyrillic е

  it('folds Cyrillic, Greek, full-width and styled letters to Latin', () => {
    expect(foldLookalikes(fake)).toBe('Netflix');
    expect(foldLookalikes('ｎｅｔｆｌｉｘ')).toBe('netflix');
    expect(foldLookalikes('ΑΖΑΜ')).toBe('AZAM');
  });

  it('matches the known service and keeps one statement key for both spellings', () => {
    expect(matchPreset(fake)?.id).toBe('netflix');
    expect(merchantKey('NETFLIX.COM SUBSCRIPTION')).toBe(merchantKey('NЕTFLIX.COM SUBSCRIPTION'));
  });

  it('flags a word that mixes alphabets, but not separate words in different alphabets', () => {
    expect(mixedScript(fake)).toBe(true);
    expect(mixedScript('billing@nеtflix.example')).toBe(true);
    expect(mixedScript('Netflix')).toBe(false);
    expect(mixedScript('Москва Netflix')).toBe(false);
  });
});

describe('Microsoft alias (security R3)', () => {
  it('matches Microsoft 365 only, not every Microsoft charge', () => {
    expect(matchPreset('MICROSOFT*MICROSOFT 365 P')?.id).toBe('m365');
    expect(matchPreset('Microsoft 365 Family')?.id).toBe('m365');
    expect(matchPreset('Office 365 renewal')?.id).toBe('m365');
    expect(matchPreset('MICROSOFT*XBOX GAME PASS')).toBeUndefined();
    expect(matchPreset('Microsoft Azure invoice')).toBeUndefined();
    expect(matchPreset('microsoft store')).toBeUndefined();
  });
});

describe('known-services list', () => {
  it('still finds every preset by its own name', () => {
    const missed = PRESETS.filter((p) => matchPreset(p.name) && matchPreset(p.name)!.id !== p.id).map((p) => p.name);
    expect(missed).toEqual([]);
    for (const [text, id] of [['Canva Pro', 'canva'], ['AZAMTV MAX', 'azam'], ['MULTICHOICE TZ', 'dstv'], ['ChatGPT Plus', 'chatgpt'], ['Notion Plus', 'notion']]) {
      expect(matchPreset(text)?.id).toBe(id);
    }
  });
});
