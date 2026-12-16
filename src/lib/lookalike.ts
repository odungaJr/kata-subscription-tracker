// Letters from other alphabets that look like Latin ones ("Nеtflix" with a Cyrillic е). Folding
// them to Latin before matching keeps one merchant under one key and stops a disguised name from
// slipping past the known-services list. Mixed alphabets in one word are also flagged to the user.
const LOOKALIKES: Record<string, string> = {
  // Cyrillic
  а: 'a', в: 'b', е: 'e', ё: 'e', к: 'k', м: 'm', н: 'h', о: 'o', р: 'p', с: 'c', т: 't', у: 'y', х: 'x', ѕ: 's', і: 'i', ї: 'i', ј: 'j', ԁ: 'd', ԛ: 'q', ԝ: 'w', ӏ: 'l', һ: 'h',
  А: 'A', В: 'B', Е: 'E', К: 'K', М: 'M', Н: 'H', О: 'O', Р: 'P', С: 'C', Т: 'T', У: 'Y', Х: 'X', Ѕ: 'S', І: 'I', Ј: 'J', Ԛ: 'Q', Ԝ: 'W',
  // Greek
  α: 'a', β: 'b', ε: 'e', ι: 'i', κ: 'k', ν: 'v', ο: 'o', ρ: 'p', τ: 't', υ: 'u', χ: 'x',
  Α: 'A', Β: 'B', Ε: 'E', Ζ: 'Z', Η: 'H', Ι: 'I', Κ: 'K', Μ: 'M', Ν: 'N', Ο: 'O', Ρ: 'P', Τ: 'T', Υ: 'Y', Χ: 'X',
};

// NFKC first turns full-width and styled letters (ｎｅｔｆｌｉｘ, 𝐧𝐞𝐭𝐟𝐥𝐢𝐱) into plain ones.
export function foldLookalikes(s: string): string {
  return s.normalize('NFKC').replace(/[Ͱ-ϿЀ-ԯ]/g, (c) => LOOKALIKES[c] ?? c);
}

// True when a single word mixes Latin letters with Cyrillic or Greek ones.
export function mixedScript(s: string): boolean {
  return s.normalize('NFKC').split(/[\s@.,:;/\\_-]+/).some((w) => /\p{Script=Latin}/u.test(w) && /[\p{Script=Cyrillic}\p{Script=Greek}]/u.test(w));
}
