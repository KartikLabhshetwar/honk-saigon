const SHAPE = /^(?=.*\p{L})(?!.*\p{M}{4})[\p{L}\p{N}][\p{L}\p{M}\p{N} ._-]*$/u;
const LIKE = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't' };
const NEVER = /fuck|n[i1]gg[ae]|faggot|cunt|motherf|b(e|eh)h?enchod|madarchod|chutiya|bhosd|địtmẹ|đụmá/u;
const WORDS = new Set('admin administrator moderator official honksaigon shit nazi hitler rape rapist porn sex dick cock penis vagina pussy whore slut bitch gandu kys địt đụ lồn cặc đĩ'.split(' '));

/** Tidies up a name as somebody typed it: one kind of space, and accents joined to their letters. */
export const tidy = (name) => (typeof name === 'string' ? name : '').normalize('NFC').replace(/\s+/g, ' ').trim();

/** What stays of a name when it no longer matters how it is spelled, so that nobody rides as "Tuan" beside "tu.an". */
export const keyOf = (name) => name.normalize('NFKC').toLowerCase().replace(/[ ._-]/g, '');

/** Why nobody can ride under a name, or nothing when it is fine. */
export function faultOf(name) {
  const { length } = [...name];
  if (length < 2 || length > 20 || !SHAPE.test(name)) return 'Use 2 to 20 letters and numbers.';
  const plain = (text) => text.replace(/\d/g, (digit) => LIKE[digit] ?? digit);
  const words = [keyOf(name), ...name.toLowerCase().split(/[ ._-]+/)].flatMap((word) => [word, plain(word)]);
  return words.some((word) => NEVER.test(word) || WORDS.has(word)) ? 'Please pick another name.' : '';
}
