export type Candidate = { id: string; questionId: string; category: string; subcategory: string };

export function selectQuestions<T extends Candidate>(
  candidates: T[], exposure: ReadonlyMap<string, number>, count: number, random: () => number,
) {
  const available = [...new Map(candidates.map((item) => [item.questionId, item])).values()]
    .map((item) => ({ item, seen: exposure.get(item.questionId) ?? 0, tie: random() }));
  const selected: T[] = [];
  const categoryUse = new Map<string, number>();
  const topicUse = new Map<string, number>();
  const recent = [...exposure.values()].sort((a, b) => b - a).slice(0, 28).at(-1) ?? Infinity;
  for (let index = 0; index < count && available.length; index++) {
    const last = selected.at(-1);
    const rank = ({ item, seen }: typeof available[number]) => [
      seen === 0 ? 0 : seen >= recent ? 2 : 1,
      Number(last?.category === item.category && last?.subcategory === item.subcategory),
      categoryUse.get(item.category) ?? 0,
      topicUse.get(item.subcategory) ?? 0,
      seen,
    ];
    available.sort((a, b) => {
      const first = rank(a);
      const second = rank(b);
      for (let position = 0; position < first.length; position++) {
        if (first[position] !== second[position]) return first[position] - second[position];
      }
      return a.tie - b.tie;
    });
    const [{ item }] = available.splice(0, 1);
    selected.push(item);
    categoryUse.set(item.category, 1 + (categoryUse.get(item.category) ?? 0));
    topicUse.set(item.subcategory, 1 + (topicUse.get(item.subcategory) ?? 0));
  }
  return selected;
}
