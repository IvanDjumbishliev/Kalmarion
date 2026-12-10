const range = (start: number, end: number) => Array.from({ length: end - start + 1 }, (_, index) => start + index);

export const mathematicsQuestions = [
  { id: 'squares', prompt: 'Name a positive perfect square between 1 and 150, inclusive.',
    answers: range(1, 12).map((number) => number ** 2) },
  { id: 'cubes', prompt: 'Name a positive perfect cube between 1 and 750, inclusive.',
    answers: range(1, 9).map((number) => number ** 3) },
  { id: 'triangular', prompt: 'Name a positive triangular number below 100.',
    answers: range(1, 13).map((number) => number * (number + 1) / 2) },
  { id: 'two-digit-primes', prompt: 'Name a two-digit prime number.',
    answers: [11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53, 59, 61, 67, 71, 73, 79, 83, 89, 97] },
  { id: 'powers-of-two', prompt: 'Name an integer power of 2 between 1 and 1500, inclusive.',
    answers: range(0, 10).map((number) => 2 ** number) },
  { id: 'factorials', prompt: 'Name a factorial of a nonnegative integer that is less than one million.',
    answers: [1, 2, 6, 24, 120, 720, 5040, 40320, 362880] },
  { id: 'fibonacci', prompt: 'Name a positive Fibonacci number below 500.',
    answers: [1, 2, 3, 5, 8, 13, 21, 34, 55, 89, 144, 233, 377] },
].map(({ answers, ...question }) => ({
  ...question, category: 'Mathematics', subcategory: 'Number sequences',
  sources: [], answers: answers.map((value) => [String(value)]),
}));
