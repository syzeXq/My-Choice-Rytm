'use strict';

const $ = id => document.getElementById(id);
const screenIds = ['intro', 'play', 'result'];
const parts = ['А', 'Б'];
const schoolScenes = 6;
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const nextButton = $('next');
const hintButton = $('hint-open');
const hints = $('hints');
const image = $('scene-image');
const habitPriority = ['evening', 'classbreak', 'street', 'classwater', 'bed', 'kitchen', 'park', 'bath', 'air', 'shop'];
const progressSlots = scenes.map(() => document.createElement('span'));
const cachedImages = new Map();
let index = 0;
let orders = [];
let previousPattern;
let choices = new Map();
let interlude = false;

const balancedPatterns = Array.from({ length: 2 ** scenes.length }, (_, bits) =>
  scenes.map((_, step) => Boolean((bits >> step) & 1)),
).filter(pattern => {
  const balanced = pattern.filter(Boolean).length === scenes.length / 2;
  const hasRepeat = pattern.some((value, step) => step > 0 && value === pattern[step - 1]);
  const hasLongRun = pattern.some((value, step) => step >= 3 && pattern.slice(step - 3, step).every(before => before === value));
  return balanced && hasRepeat && !hasLongRun;
});

function label(tag, text, className) {
  const element = document.createElement(tag);
  element.textContent = text;
  if (className) element.className = className;
  return element;
}

function setScreen(screen) {
  for (const id of screenIds) $(id).hidden = screen !== id;
  $('journey').hidden = screen === 'intro';
  $('game-name').hidden = screen !== 'intro';
}

function focusTitle(id) {
  window.scrollTo(0, 0);
  $(id).focus({ preventScroll: true });
}

function updateProgress(text, activeIndex = -1) {
  const count = choices.size;
  $('step-label').textContent = text;
  $('progress').setAttribute('aria-valuenow', String(count));
  $('progress').setAttribute('aria-valuetext', `${count} із ${scenes.length} рішень завершено`);
  progressSlots.forEach((slot, i) => {
    slot.classList.toggle('complete', i < count);
    slot.classList.toggle('current', i === activeIndex && i === count);
  });
}

function picture(sceneId) {
  return `assets/${sceneId}.webp`;
}

function preload(sceneId) {
  if (!sceneId || cachedImages.has(sceneId)) return;
  const preloaded = new Image();
  preloaded.src = picture(sceneId);
  cachedImages.set(sceneId, preloaded);
}

function drawScene(scene) {
  image.alt = scene.alt;
  image.src = picture(scene.id);
  $('scene-frame').dataset.scene = scene.id;
  const time = $('scene-time');
  time.dateTime = scene.time;
  time.textContent = scene.time;
  $('scene-place').textContent = scene.place;
  $('scene-title').textContent = scene.title;
  $('scene-context').textContent = scene.context;
  $('thought').textContent = scene.thought ? `«${scene.thought}»` : '';
  $('thought').hidden = !scene.thought;
  $('feedback').replaceChildren();
  $('answers').replaceChildren();
  $('play').classList.toggle('interlude', interlude);
  if (!motion.matches) {
    image.animate([{ opacity: .83 }, { opacity: 1 }], { duration: 240, easing: 'ease-out' });
    $('scene-title').animate([{ transform: 'translateY(3px)' }, { transform: 'translateY(0)' }], { duration: 190, easing: 'ease-out' });
  }
}

function answerButton(answer, position) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'answer';
  button.dataset.answer = answer.id;
  const key = label('span', parts[position], 'option-key');
  key.setAttribute('aria-hidden', 'true');
  button.append(key, label('span', answer.text, 'option-text'));
  return button;
}

function playScene() {
  const scene = scenes[index];
  interlude = false;
  setScreen('play');
  drawScene(scene);
  $('answers').hidden = false;
  $('answers').append(...orders[index].map(answerButton));
  hintButton.hidden = false;
  nextButton.hidden = true;
  nextButton.textContent = index === scenes.length - 1 ? 'До підсумку' : 'Далі';
  updateProgress(`Рішення ${index + 1} із ${scenes.length}`, index);
  const following = index === schoolScenes - 1 ? schoolInterlude.id : scenes[index + 1]?.id;
  preload(following);
  focusTitle('scene-title');
}

function start() {
  const patterns = balancedPatterns.filter(pattern => pattern !== previousPattern);
  const pattern = patterns[Math.floor(Math.random() * patterns.length)];
  previousPattern = pattern;
  orders = scenes.map((scene, step) => {
    const good = scene.answers.find(answer => answer.good);
    const other = scene.answers.find(answer => !answer.good);
    return pattern[step] ? [good, other] : [other, good];
  });
  index = 0;
  choices = new Map();
  playScene();
}

function choose(event) {
  const button = event.target.closest('button[data-answer]');
  const scene = scenes[index];
  if (!button || interlude || choices.has(scene.id)) return;
  const selected = scene.answers.find(answer => answer.id === button.dataset.answer);
  if (!selected) return;
  choices.set(scene.id, selected.id);
  for (const option of $('answers').children) option.disabled = true;
  button.classList.add(selected.good ? 'chosen-good' : 'chosen-other');
  const key = button.querySelector('.option-key');
  key.textContent = selected.good ? '✓' : '–';
  const kind = selected.good ? 'good' : 'other';
  const title = selected.good ? 'Вдале рішення' : 'Можна покращити';
  $('feedback').append(label('strong', title, `feedback-${kind}`), label('p', selected.why));
  updateProgress(`Рішення ${index + 1} із ${scenes.length}`, index);
  nextButton.hidden = false;
  nextButton.focus();
}

function showSchoolInterlude() {
  interlude = true;
  drawScene(schoolInterlude);
  $('answers').hidden = true;
  hintButton.hidden = true;
  nextButton.hidden = false;
  nextButton.textContent = 'Продовжити день';
  updateProgress(`${choices.size} із ${scenes.length} рішень`);
  preload(scenes[index].id);
  focusTitle('scene-title');
}

function advance() {
  if (interlude) {
    playScene();
    return;
  }
  if (!choices.has(scenes[index].id)) return;
  if (index === scenes.length - 1) {
    showResults();
    return;
  }
  index += 1;
  if (index === schoolScenes) showSchoolInterlude();
  else playScene();
}

function openHints() {
  const entries = scenes[index].hints.map(([question, reply]) => {
    const detail = document.createElement('details');
    detail.append(label('summary', question), label('p', reply));
    return detail;
  });
  $('hint-list').replaceChildren(...entries);
  hints.showModal();
}

function reviewItem({ scene, answer }) {
  const row = label('li', '', answer.good ? 'review-good' : 'review-other');
  const time = label('time', scene.time);
  time.dateTime = scene.time;
  const heading = document.createElement('div');
  heading.append(time, label('strong', scene.title), label('span', answer.good ? 'Вдале рішення' : 'Можна покращити'));
  row.append(heading, label('p', answer.text, 'review-choice'), label('p', answer.why));
  return row;
}

function showResults() {
  const results = scenes.map(scene => ({ scene, answer: scene.answers.find(answer => answer.id === choices.get(scene.id)) }));
  const score = results.filter(result => result.answer.good).length;
  const mistakes = new Map(results.filter(result => !result.answer.good).map(result => [result.scene.id, result.scene.habit]));
  const habit = mistakes.size ? mistakes.get(habitPriority.find(id => mistakes.has(id))) : scenes.at(-1).habit;
  $('score').textContent = `${score} / ${scenes.length}`;
  $('score-caption').textContent = !mistakes.size ? 'Усі рішення вдалі. Одну з цих звичок можна продовжити завтра.' : 'Завтра можна почати з однієї дії. Ось звичка, підібрана за моїми рішеннями.';
  $('habit-label').textContent = mistakes.size ? 'Звичка на завтра' : 'Звичка, яку варто продовжити';
  $('habit-title').textContent = habit[0];
  $('habit-description').textContent = habit[1];
  $('review').open = false;
  $('review-list').replaceChildren(...results.map(reviewItem));
  updateProgress(`${scenes.length} із ${scenes.length} рішень`);
  setScreen('result');
  focusTitle('result-title');
}

$('progress').append(...progressSlots);
$('start').addEventListener('click', start);
$('answers').addEventListener('click', choose);
nextButton.addEventListener('click', advance);
hintButton.addEventListener('click', openHints);
$('hint-close').addEventListener('click', () => hints.close());
hints.addEventListener('close', () => hintButton.focus({ preventScroll: true }));
$('restart').addEventListener('click', () => {
  setScreen('intro');
  focusTitle('intro-title');
});
