import { depthZone, maxDepth, metresPerPoint, rarityLabel } from './dive.mjs';
import { questions } from './questions.mjs';
import { drawQuestions, scoreAnswer, secondsPerQuestion } from './rules.mjs';

const byId = (id) => document.getElementById(id);
const intro = byId('intro');
const round = byId('round');
const summary = byId('summary');
const prompt = byId('prompt');
const form = byId('answer-form');
const answer = byId('answer');
const feedback = byId('feedback');
const outcome = byId('outcome');
const next = byId('next');
const timer = byId('timer');
const timeBar = byId('time-bar');
const bestKey = 'long-shot-best';

let best = 0;
try {
  const saved = Number(localStorage.getItem(bestKey));
  if (Number.isInteger(saved) && saved >= 0 && saved <= 700) best = saved;
} catch {
  // The game still works if browser storage is unavailable.
}
byId('best').textContent = best;

let run = [];
let results = [];
let total = 0;
let deadline;
let clock;

function start() {
  run = drawQuestions(questions, run);
  results = [];
  total = 0;
  updateDepth();
  intro.hidden = true;
  summary.hidden = true;
  round.hidden = false;
  showQuestion();
}

function updateDepth() {
  const depth = total * metresPerPoint;
  byId('zone').textContent = depthZone(depth);
  byId('depth').textContent = `${depth.toLocaleString('en')} m`;
  byId('water').style.setProperty('--descent', `${100 * depth / maxDepth}%`);
}

function showQuestion() {
  const question = run[results.length];
  byId('position').textContent = `Question ${results.length + 1} of ${run.length}`;
  prompt.textContent = question.prompt;
  feedback.hidden = true;
  form.hidden = false;
  form.reset();
  deadline = performance.now() + secondsPerQuestion * 1000;
  updateClock();
  clock = setInterval(updateClock, 100);
  prompt.focus();
}

function updateClock() {
  const seconds = Math.max(0, Math.ceil((deadline - performance.now()) / 1000));
  timer.textContent = `${seconds}s`;
  timeBar.value = seconds;
  if (seconds === 0) finishQuestion('timeout');
}

function finishQuestion(reason) {
  if (form.hidden) return;
  if (performance.now() >= deadline) reason = 'timeout';
  clearInterval(clock);
  if (reason === 'timeout') {
    timer.textContent = '0s';
    timeBar.value = 0;
  }
  const question = run[results.length];
  const submitted = reason === 'answer' ? answer.value.trim() : '';
  const points = scoreAnswer(question, submitted);
  results.push({ question, submitted, points, reason });
  total += points;
  if (points) updateDepth();
  form.hidden = true;
  feedback.hidden = false;

  const messages = {
    timeout: 'Time’s up',
    skip: 'Skipped',
    answer: rarityLabel(points),
  };
  outcome.textContent = `${messages[reason]} · +${points} points`;
  byId('example').textContent = `100-point answer: ${question.answers.at(-1)[0]}`;
  next.textContent = results.length === run.length ? 'See results' : 'Next question';
  outcome.focus();
}

function showSummary() {
  if (total > best) {
    best = total;
    byId('best').textContent = best;
    try {
      localStorage.setItem(bestKey, String(best));
    } catch {
      // Keep the best score for this session when storage is unavailable.
    }
  }

  byId('results').replaceChildren(...results.map(({ question, submitted, points, reason }) => {
    const row = document.createElement('li');
    const detail = document.createElement('p');
    detail.className = 'points';
    const response = submitted || (reason === 'timeout' ? 'Time expired' : 'Skipped');
    detail.textContent = `${response} · ${points} pts · 100-point answer: ${question.answers.at(-1)[0]}`;
    row.append(question.prompt, detail);
    return row;
  }));

  const heading = byId('total');
  heading.textContent = `${total} / ${run.length * 100} points`;
  round.hidden = true;
  summary.hidden = false;
  heading.focus();
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  if (answer.value.trim()) finishQuestion('answer');
});
byId('skip').addEventListener('click', () => finishQuestion('skip'));
next.addEventListener('click', () => {
  if (results.length === run.length) showSummary();
  else showQuestion();
});
byId('start').addEventListener('click', start);
byId('replay').addEventListener('click', start);
