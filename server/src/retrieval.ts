import type { ChatMessage, Source } from "@stream-desk/contracts";

const stopWords = new Set(
  "a about after again all am an and any are as at be been before but by can could did do does for from get got had has have help how i if in into is it its may me much my need no not of on or our please should so some than that the their them then there these they this to too up us want was we were what when where which who why will with would you your".split(
    " ",
  ),
);

function tokenize(text: string) {
  return text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length > 1 && !stopWords.has(word))
    .map((word) => (word.length > 4 ? word.replace(/(ing|ed|es|s)$/, "") : word.replace(/s$/, "")));
}

export function createSearch(corpus: Source[]) {
  const documents = corpus.map((source) => ({
    source,
    terms: tokenize(`${source.title} ${source.title} ${source.title} ${source.body}`),
  }));
  const averageLength =
    documents.reduce((total, document) => total + document.terms.length, 0) / documents.length;
  const frequency = new Map<string, number>();
  for (const { terms } of documents) {
    for (const term of new Set(terms)) frequency.set(term, (frequency.get(term) ?? 0) + 1);
  }

  return (query: string, limit = 3): Source[] => {
    const queryTerms = [...new Set(tokenize(query))];
    const scored = documents.map(({ source, terms }) => {
      let score = 0;
      for (const term of queryTerms) {
        const count = terms.filter((candidate) => candidate === term).length;
        if (count === 0) continue;
        const seen = frequency.get(term) ?? 0;
        const rarity = Math.log(1 + (documents.length - seen + 0.5) / (seen + 0.5));
        score +=
          (rarity * count * 2.2) / (count + 1.2 * (0.25 + (0.75 * terms.length) / averageLength));
      }
      return { source, score };
    });
    const best = Math.max(0, ...scored.map(({ score }) => score));
    return scored
      .filter(({ score }) => score > 0 && score >= best / 2)
      .sort((left, right) => right.score - left.score)
      .slice(0, limit)
      .map(({ source }) => source);
  };
}

export function retrieve(search: ReturnType<typeof createSearch>, messages: ChatMessage[]) {
  const [previous, latest] = [undefined, ...messages.filter(({ role }) => role === "user")].slice(
    -2,
  );
  const direct = search(latest?.content ?? "");
  if (direct.length > 0 || !previous) return direct;
  return search(`${previous.content} ${latest?.content}`);
}
