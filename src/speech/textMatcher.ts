import type { DiffSegment, RecognitionEvaluation } from '../types/corpus';

/**
 * Normalizes Japanese and English text for fair speech-recognition comparison:
 * - NFKC normalization (full-width -> half-width alphanumerics)
 * - Lowercase
 * - Katakana -> Hiragana conversion
 * - Strip punctuation and whitespace
 */
export function normalizeForComparison(input: string): string {
  const nfkc = input.normalize('NFKC').toLowerCase();
  // Convert katakana (U+30A1..U+30F6) to hiragana (U+3041..U+3096)
  const hira = nfkc.replace(/[\u30a1-\u30f6]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 0x60),
  );
  // Normalize basic Japanese kanji numerals to ASCII digits so "二時" matches "2時"
  const digitMap: Record<string, string> = {
    〇: '0',
    零: '0',
    一: '1',
    二: '2',
    三: '3',
    四: '4',
    五: '5',
    六: '6',
    七: '7',
    八: '8',
    九: '9',
  };
  const digits = hira.replace(/[〇零一二三四五六七八九]/g, (ch) => digitMap[ch] ?? ch);
  // Remove punctuation, symbols, and whitespace (keep prolonged sound mark ー)
  return digits
    .replace(/[\s\u3000、。,.!！?？「」『』（）()［］[\]【】・…:;'"`~～\-—_／/]/g, '')
    .trim();
}

/**
 * Computes Levenshtein edit distance and character-level diff segments
 * transforming `expected` into `actual`.
 */
export function computeCharDiff(
  expected: string,
  actual: string,
): { distance: number; diff: DiffSegment[] } {
  const a = Array.from(expected);
  const b = Array.from(actual);
  const m = a.length;
  const n = b.length;

  const dp: number[][] = Array.from({ length: m + 1 }, () =>
    new Array<number>(n + 1).fill(0),
  );

  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1, // delete (missed in speech)
        dp[i][j - 1] + 1, // insert (extra in speech)
        dp[i - 1][j - 1] + cost, // substitute / match
      );
    }
  }

  // Backtrack
  const rawOps: DiffSegment[] = [];
  let i = m;
  let j = n;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && a[i - 1] === b[j - 1]) {
      rawOps.push({ type: 'equal', text: a[i - 1] });
      i--;
      j--;
    } else if (i > 0 && j > 0 && dp[i][j] === dp[i - 1][j - 1] + 1) {
      // Treat substitution as delete expected + insert actual for crystal-clear UI highlighting
      rawOps.push({ type: 'insert', text: b[j - 1] });
      rawOps.push({ type: 'delete', text: a[i - 1] });
      i--;
      j--;
    } else if (i > 0 && dp[i][j] === dp[i - 1][j] + 1) {
      rawOps.push({ type: 'delete', text: a[i - 1] });
      i--;
    } else {
      rawOps.push({ type: 'insert', text: b[j - 1] });
      j--;
    }
  }

  rawOps.reverse();

  // Merge consecutive segments of the same type
  const merged: DiffSegment[] = [];
  for (const op of rawOps) {
    const prev = merged[merged.length - 1];
    if (prev && prev.type === op.type) {
      prev.text += op.text;
    } else {
      merged.push({ ...op });
    }
  }

  return { distance: dp[m][n], diff: merged };
}

/**
 * Evaluates how accurately the spoken transcript matches the prompt text (or reading).
 */
export function evaluateReadingAccuracy(
  expectedText: string,
  expectedReading: string | undefined,
  recognizedText: string,
  passThresholdPercent: number,
): RecognitionEvaluation {
  const normRecognized = normalizeForComparison(recognizedText);
  const normText = normalizeForComparison(expectedText);

  if (!normRecognized) {
    return {
      recognizedText,
      normalizedExpected: normText,
      normalizedRecognized: '',
      similarity: 0,
      verdict: 'fail',
      diff: normText ? [{ type: 'delete', text: normText }] : [],
      matchedAgainst: 'text',
    };
  }

  const textResult = scorePair(normText, normRecognized);
  let best: {
    similarity: number;
    diff: DiffSegment[];
    expected: string;
    matchedAgainst: 'text' | 'reading';
  } = { ...textResult, expected: normText, matchedAgainst: 'text' };

  if (expectedReading && expectedReading.trim()) {
    const normReading = normalizeForComparison(expectedReading);
    if (normReading) {
      const readingResult = scorePair(normReading, normRecognized);
      if (readingResult.similarity > best.similarity) {
        best = {
          ...readingResult,
          expected: normReading,
          matchedAgainst: 'reading' as const,
        };
      }
    }
  }

  const warnThreshold = Math.max(55, passThresholdPercent - 18);
  let verdict: RecognitionEvaluation['verdict'];
  if (best.similarity >= passThresholdPercent) {
    verdict = 'pass';
  } else if (best.similarity >= warnThreshold) {
    verdict = 'warn';
  } else {
    verdict = 'fail';
  }

  return {
    recognizedText: recognizedText.trim(),
    normalizedExpected: best.expected,
    normalizedRecognized: normRecognized,
    similarity: best.similarity,
    verdict,
    diff: best.diff,
    matchedAgainst: best.matchedAgainst,
  };
}

function scorePair(expected: string, actual: string) {
  const { distance, diff } = computeCharDiff(expected, actual);
  const maxLen = Math.max(Array.from(expected).length, Array.from(actual).length, 1);
  const similarity = Math.max(0, Math.round(((maxLen - distance) / maxLen) * 100));
  return { similarity, diff };
}
