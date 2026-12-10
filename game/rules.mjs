export const questionsPerRun = 7;
export const secondsPerQuestion = 25;

function normalize(answer) {
  return answer.toLowerCase().normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}]/gu, '');
}

export function scoreAnswer(question, answer) {
  const submitted = normalize(answer);
  const rank = question.answers.findIndex((aliases) =>
    aliases.some((alias) => normalize(alias) === submitted));
  if (rank < 0) return 0;
  if (rank === question.answers.length - 1) return 100;
  return 20 + Math.round(65 * rank / Math.max(1, question.answers.length - 2));
}

export function drawQuestions(bank, previous = []) {
  const unseen = bank.filter((question) => !previous.includes(question));
  const pool = unseen.length >= questionsPerRun ? unseen : [...bank];
  for (let index = 0; index < questionsPerRun; index++) {
    const pick = index + Math.floor(Math.random() * (pool.length - index));
    [pool[index], pool[pick]] = [pool[pick], pool[index]];
  }
  return pool.slice(0, questionsPerRun);
}
