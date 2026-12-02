export interface DictationDiffItem {
  type: "correct" | "erreur" | "oubli" | "ajout";
  expected?: string;
  actual?: string;
  category?: "orthographe" | "grammaire" | "conjugaison" | "ponctuation" | "oubli" | "ajout";
  explanation?: string;
}

function tokenizeWords(text: string): string[] {
  return text
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function stripPunctuation(word: string): string {
  return word.replace(/^[«"'(\[]+|[»"'),.;:!?\]]+$/g, "");
}

function normalizeForCompare(word: string): string {
  return stripPunctuation(word)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export function alignWordsLCS(expectedWords: string[], actualWords: string[]): DictationDiffItem[] {
  const m = expectedWords.length;
  const n = actualWords.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      if (normalizeForCompare(expectedWords[i - 1]) === normalizeForCompare(actualWords[j - 1])) {
        dp[i][j] = dp[i - 1][j - 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i - 1][j], dp[i][j - 1]);
      }
    }
  }

  const ops: DictationDiffItem[] = [];
  let i = m;
  let j = n;

  while (i > 0 || j > 0) {
    if (
      i > 0 &&
      j > 0 &&
      normalizeForCompare(expectedWords[i - 1]) === normalizeForCompare(actualWords[j - 1])
    ) {
      const exp = expectedWords[i - 1];
      const act = actualWords[j - 1];
      if (exp === act) {
        ops.push({ type: "correct", expected: exp, actual: act });
      } else {
        const expClean = stripPunctuation(exp);
        const actClean = stripPunctuation(act);
        const category =
          expClean === actClean
            ? "ponctuation"
            : expClean.toLowerCase() === actClean.toLowerCase()
            ? "orthographe"
            : "orthographe";
        ops.push({
          type: "erreur",
          expected: exp,
          actual: act,
          category,
          explanation:
            category === "ponctuation"
              ? `Vérifie la ponctuation ou les majuscules autour de « ${exp} ».`
              : `Attention aux accents ou à la majuscule : on écrit « ${exp} » et non « ${act} ».`,
        });
      }
      i--;
      j--;
    } else if (i > 0 && j > 0 && dp[i - 1][j] === dp[i][j - 1]) {
      // Substitution (misspelling, grammar, conjugation)
      const exp = expectedWords[i - 1];
      const act = actualWords[j - 1];
      const expLower = stripPunctuation(exp).toLowerCase();
      const actLower = stripPunctuation(act).toLowerCase();

      let category: DictationDiffItem["category"] = "orthographe";
      if (
        (expLower.endsWith("s") && !actLower.endsWith("s")) ||
        (!expLower.endsWith("s") && actLower.endsWith("s")) ||
        (expLower.endsWith("x") && !actLower.endsWith("x"))
      ) {
        category = "grammaire";
      } else if (
        /(ent|ait|aient|ons|ez|erai|era|é|ée|és|ées|it|ut)$/.test(expLower) ||
        /(ent|ait|aient|ons|ez|erai|era|é|ée|és|ées|it|ut)$/.test(actLower)
      ) {
        category = "conjugaison";
      }

      ops.push({
        type: "erreur",
        expected: exp,
        actual: act,
        category,
        explanation: `On attendait « ${exp} » au lieu de « ${act} ».`,
      });
      i--;
      j--;
    } else if (i > 0 && (j === 0 || dp[i - 1][j] >= dp[i][j - 1])) {
      ops.push({
        type: "oubli",
        expected: expectedWords[i - 1],
        category: "oubli",
        explanation: `Mot oublié : « ${expectedWords[i - 1]} ».`,
      });
      i--;
    } else if (j > 0) {
      ops.push({
        type: "ajout",
        actual: actualWords[j - 1],
        category: "ajout",
        explanation: `Mot ajouté en trop : « ${actualWords[j - 1]} ».`,
      });
      j--;
    }
  }

  return ops.reverse();
}

export function evaluateDictationBaseline(originalText: string, studentText: string, maxScore = 20) {
  const expectedWords = tokenizeWords(originalText);
  const actualWords = tokenizeWords(studentText);
  const diffs = alignWordsLCS(expectedWords, actualWords);

  const correctCount = diffs.filter((d) => d.type === "correct").length;
  const errorCount = diffs.filter((d) => d.type !== "correct").length;
  const totalExpected = Math.max(1, expectedWords.length);

  // Bareme: -0.5 or -1 depending on scale and text length
  const penaltyPerError = maxScore === 10 ? 0.5 : 1;
  const rawScore = Math.max(0, maxScore - errorCount * penaltyPerError);
  const roundedScore = Math.round(rawScore * 2) / 2;
  const successRate = Math.round((correctCount / totalExpected) * 100);

  return {
    diffs,
    wordCount: expectedWords.length,
    correctWords: correctCount,
    errorCount,
    successRate,
    score: roundedScore,
    maxScore,
    baremeText: `Barème appliqué : ${maxScore} points au départ, -${penaltyPerError} pt par erreur (orthographe, grammaire, conjugaison, omission ou ajout).`,
  };
}

export function analyzeReadingTranscript(targetText: string, recognizedText: string) {
  const expected = tokenizeWords(targetText);
  const actual = tokenizeWords(recognizedText);
  const diffs = alignWordsLCS(expected, actual);

  const recognizedCount = diffs.filter((d) => d.type === "correct").length;
  const possibleOmissions = diffs
    .filter((d) => d.type === "oubli" && d.expected)
    .map((d) => d.expected as string);
  const uncertainties = diffs
    .filter((d) => d.type === "erreur" && d.expected && d.actual)
    .map((d) => ({
      expected: d.expected as string,
      heard: d.actual as string,
      note:
        normalizeForCompare(d.expected!) === normalizeForCompare(d.actual!)
          ? "Variation probable de ponctuation ou d'accent (souvent due à la transcription automatique)."
          : "Écart possible : vérifie en réécoutant s'il s'agit d'une hésitation ou d'une imprécision du micro.",
    }));

  const ratio = expected.length > 0 ? recognizedCount / expected.length : 0;
  const fluencyLabel =
    ratio >= 0.85
      ? "Lecture fluide et bien reconnue"
      : ratio >= 0.6
      ? "Lecture en progrès — quelques mots à articuler davantage"
      : "Lecture hésitante ou prise de son perturbée — réécoute le passage";

  return {
    expectedCount: expected.length,
    recognizedCount,
    possibleOmissions,
    uncertainties,
    fluencyLabel,
    ratioPercent: Math.round(ratio * 100),
  };
}

// French syllable & versification analyzer
export function analyzeFrenchPoemVersification(poemText: string) {
  const lines = poemText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const vowels = /[aeiouyàâäéèêëîïôöùûüœæ]/i;

  const lineAnalyses = lines.map((line, index) => {
    // Clean punctuation for syllabification while keeping words
    const words = line
      .replace(/[.,;:!?«»"'()—-]/g, " ")
      .trim()
      .split(/\s+/)
      .filter(Boolean);

    const wordSyllables: Array<{ word: string; syllables: string[]; count: number; note?: string }> = [];
    let totalSyllables = 0;

    for (let wIdx = 0; wIdx < words.length; wIdx++) {
      const word = words[wIdx];
      const nextWord = words[wIdx + 1] ?? "";
      const isLastWordInLine = wIdx === words.length - 1;

      // Split into rough phonetic vowel-nuclei groups
      const rawGroups = word.match(/[^aeiouyàâäéèêëîïôöùûüœæ]*[aeiouyàâäéèêëîïôöùûüœæ]+(?:[^aeiouyàâäéèêëîïôöùûüœæ]*(?=$|[^aeiouyàâäéèêëîïôöùûüœæ]))?/gi) || [word];

      // Heuristic syllable segmentation
      const segments: string[] = [];
      let current = "";
      for (let i = 0; i < word.length; i++) {
        const ch = word[i];
        const prev = i > 0 ? word[i - 1] : "";
        const next = i + 1 < word.length ? word[i + 1] : "";
        current += ch;
        if (vowels.test(ch) && !vowels.test(next)) {
          // Vowel cluster ended
          if (i < word.length - 1) {
            // Check consonant cluster between vowels
            const rest = word.slice(i + 1);
            const m = rest.match(/^([^aeiouyàâäéèêëîïôöùûüœæ]+)([aeiouyàâäéèêëîïôöùûüœæ])/i);
            if (m) {
              const cons = m[1];
              if (cons.length >= 2) {
                current += cons[0];
                i += 1;
              }
              segments.push(current);
              current = "";
            }
          }
        }
        void prev;
        void rawGroups;
      }
      if (current) segments.push(current);

      let count = Math.max(1, segments.length);
      let note: string | undefined;

      // E muet final handling
      const lower = word.toLowerCase();
      if (lower.length > 2 && lower.endsWith("e") && !/[éèêë]$/i.test(lower)) {
        if (isLastWordInLine) {
          count = Math.max(1, count - 1);
          note = "e muet en fin de vers (non compté)";
        } else if (nextWord && /^[aeiouyàâäéèêëîïôöùûüœæh]/i.test(nextWord)) {
          count = Math.max(1, count - 1);
          note = `élision du « e » devant « ${nextWord} »`;
        } else {
          note = "« e » prononcé devant consonne (+1 syllabe)";
        }
      }

      totalSyllables += count;
      wordSyllables.push({
        word,
        syllables: segments,
        count,
        note,
      });
    }

    let meterName = `${totalSyllables} syllabes`;
    if (totalSyllables === 12) meterName = "Alexandrin (12 syllabes)";
    else if (totalSyllables === 10) meterName = "Décasyllabe (10 syllabes)";
    else if (totalSyllables === 8) meterName = "Octosyllabe (8 syllabes)";
    else if (totalSyllables === 6) meterName = "Hexasyllabe (6 syllabes)";

    // Ending sound for rhyme check
    const lastWord = (words[words.length - 1] ?? "").toLowerCase().replace(/[^a-zàâäéèêëîïôöùûüœæ]/g, "");
    const rhymeKey = lastWord.slice(-3);

    return {
      lineNumber: index + 1,
      text: line,
      totalSyllables,
      meterName,
      wordSyllables,
      rhymeEnding: rhymeKey,
    };
  });

  // Rhyme scheme for first 4 lines if >= 4
  let rhymeDisposition = "Disposition libre / à observer strophe par strophe";
  if (lineAnalyses.length >= 4) {
    const r = lineAnalyses.slice(0, 4).map((l) => l.rhymeEnding.slice(-2));
    if (r[0] === r[1] && r[2] === r[3]) rhymeDisposition = "Rimes plates / suivies (AABB)";
    else if (r[0] === r[2] && r[1] === r[3]) rhymeDisposition = "Rimes croisées (ABAB)";
    else if (r[0] === r[3] && r[1] === r[2]) rhymeDisposition = "Rimes embrassées (ABBA)";
  }

  return {
    lineCount: lineAnalyses.length,
    rhymeDisposition,
    lines: lineAnalyses,
  };
}
