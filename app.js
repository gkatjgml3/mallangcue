"use strict";

const storageKey = "mallangcue.cards.v1";
const sessionKey = "mallangcue.profile.v1";
const profilePrefix = "mallangcue.workspace.v1:";
const exampleCards = [
  { title: "발표 소개", keywords: "말랑큐\n발표할 때 보는 키워드 카드" },
  { title: "문제 상황", keywords: "원고가 길어지면 읽게 됨\n발표 중에 순서를 놓침" },
  { title: "해결 아이디어", keywords: "준비할 때 순서 정하기\n발표할 때 한 장씩 보기\n현재 순서와 시간 확인" },
];
const byId = (id) => document.getElementById(id);
const list = byId("card-list");
const editor = byId("editor");
const titleInput = byId("title-input");
const keywordsInput = byId("keywords-input");
const announce = byId("announce");
const warning = byId("storage-warning");

let profileName = "";
let cards = [];
let deck = null;
let slideIndex = 0;
let importRequest = 0;
let editingIndex = null;
let editingSource = null;
let editorTrigger = null;
let currentIndex = 0;
let timerId;
let startedAt;

function openWorkspace(name) {
  profileName = name;
  cards = [];
  deck = null;
  slideIndex = 0;
  warning.hidden = true;
  try {
    const workspace = JSON.parse(localStorage.getItem(profilePrefix + name));
    if (workspace) {
      cards = workspace.cards ?? [];
      deck = workspace.deck ?? null;
    } else {
      const legacy = JSON.parse(localStorage.getItem(storageKey));
      if (Array.isArray(legacy)) {
        localStorage.setItem(profilePrefix + name, JSON.stringify({ cards: legacy, deck: null }));
        localStorage.removeItem(storageKey);
        cards = legacy;
      }
    }
    localStorage.setItem(sessionKey, name);
  } catch {
    warning.hidden = false;
  }
  byId("login").hidden = true;
  byId("prepare").hidden = false;
  byId("profile-greeting").textContent = `${name}님의 발표 공간이에요.`;
  byId("material-status").textContent = deck
    ? "슬라이드를 고르고 발표 키워드를 직접 적어 보세요."
    : "PPTX를 불러오면 슬라이드의 글자를 볼 수 있어요.";
  renderSlides();
  renderList();
}

function saveCards() {
  try {
    localStorage.setItem(profilePrefix + profileName, JSON.stringify({ cards, deck }));
    warning.hidden = true;
  } catch {
    warning.hidden = false;
  }
  renderList();
}

byId("login-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const input = byId("profile-name");
  const name = input.value.trim();
  if (!name) {
    input.setCustomValidity("닉네임을 입력해 주세요.");
    input.reportValidity();
    return;
  }
  openWorkspace(name);
  byId("prepare-title").focus();
});
byId("profile-name").addEventListener("input", (event) => event.target.setCustomValidity(""));
byId("logout").addEventListener("click", () => {
  importRequest++;
  try {
    localStorage.removeItem(sessionKey);
  } catch {
    // The current workspace can still be closed when browser storage is disabled.
  }
  profileName = "";
  cards = [];
  deck = null;
  byId("prepare").hidden = true;
  byId("login").hidden = false;
  byId("profile-name").value = "";
  byId("profile-name").focus();
});

function renderSlides() {
  byId("slide-browser").hidden = !deck;
  if (!deck) return;
  const slide = deck.slides[slideIndex];
  byId("deck-name").textContent = deck.name;
  byId("slide-position").textContent = `${slideIndex + 1} / ${deck.slides.length}`;
  byId("slide-title").textContent = slide.title;
  byId("slide-text").textContent = slide.text ||
    (slide.title === `슬라이드 ${slideIndex + 1}` ? "이 슬라이드에서 읽을 수 있는 글자가 없어요." : "");
  byId("slide-prev").disabled = slideIndex === 0;
  byId("slide-next").disabled = slideIndex === deck.slides.length - 1;
}

const pptFile = byId("ppt-file");
byId("choose-ppt").addEventListener("click", () => pptFile.click());
pptFile.addEventListener("change", async () => {
  const file = pptFile.files[0];
  pptFile.value = "";
  if (!file) return;
  const request = ++importRequest;
  const status = byId("material-status");
  status.textContent = "PPT를 읽고 있어요…";
  try {
    const slides = await readPresentation(file);
    if (request !== importRequest) return;
    deck = { name: file.name, slides };
    slideIndex = 0;
    saveCards();
    renderSlides();
    status.textContent = `${slides.length}장 불러왔어요. 슬라이드를 골라 큐카드를 등록해 보세요.`;
  } catch (error) {
    if (request === importRequest) status.textContent = error.message;
  }
});
byId("slide-prev").addEventListener("click", () => {
  if (slideIndex > 0) slideIndex--;
  renderSlides();
});
byId("slide-next").addEventListener("click", () => {
  if (deck && slideIndex + 1 < deck.slides.length) slideIndex++;
  renderSlides();
});

function sourceLabel(source) {
  return `${source.deckName} · 슬라이드 ${source.number}`;
}

function sourceText(source) {
  return [source.title, source.text].filter(Boolean).join("\n");
}

function element(tag, className, content) {
  const item = document.createElement(tag);
  item.className = className;
  if (content !== undefined) item.textContent = content;
  return item;
}

function numberLabel(index) {
  return String(index + 1).padStart(2, "0");
}

function rankButton(index, direction) {
  const earlier = direction < 0;
  const button = element("button", "button icon", earlier ? "↑" : "↓");
  button.type = "button";
  button.setAttribute("aria-label", `${index + 1}번 카드 ${earlier ? "위로" : "아래로"} 이동`);
  const target = index + direction;
  button.disabled = target < 0 || target >= cards.length;
  button.addEventListener("click", () => {
    [cards[index], cards[target]] = [cards[target], cards[index]];
    saveCards();
    const row = list.children[target];
    const sameDirection = row.querySelectorAll(".card-rank button")[earlier ? 0 : 1];
    (sameDirection.disabled ? row.querySelector(".card-open") : sameDirection).focus();
    announce.textContent = `${cards[target].title} 카드가 ${target + 1}번으로 이동했어요.`;
  });
  return button;
}

function renderList() {
  byId("card-count").textContent = `큐카드 ${cards.length}장`;
  byId("empty").hidden = cards.length > 0;
  byId("start").disabled = cards.length === 0;
  list.replaceChildren(...cards.map((card, index) => {
    const row = element("li", "list-card");
    const open = element("button", "card-open");
    open.type = "button";
    open.setAttribute("aria-label", `${index + 1}번 카드 ${card.title} 수정`);
    const copy = element("span", "card-copy");
    copy.append(element("strong", "", card.title));
    const firstKeyword = card.keywords.split("\n").find((line) => line.trim());
    if (card.source) copy.append(element("small", "", sourceLabel(card.source)));
    else if (firstKeyword) copy.append(element("small", "", firstKeyword));
    open.append(element("span", "number", numberLabel(index)), copy);
    open.addEventListener("click", () => openEditor(index, open));
    const rank = element("div", "card-rank");
    rank.append(rankButton(index, -1), rankButton(index, 1));
    row.append(open, rank);
    return row;
  }));
}

function openEditor(index, trigger, source = null) {
  const card = cards[index];
  editingIndex = index;
  editingSource = card?.source ?? source;
  editorTrigger = trigger;
  byId("editor-title").textContent = card ? "카드 수정" : "카드 등록";
  byId("delete-card").hidden = !card;
  byId("confirm-delete").hidden = true;
  titleInput.value = card?.title ?? editingSource?.title.slice(0, 45) ?? "";
  titleInput.setCustomValidity("");
  keywordsInput.value = card?.keywords ?? "";
  const sourcePreview = byId("editor-source");
  sourcePreview.hidden = !editingSource;
  sourcePreview.open = Boolean(editingSource);
  byId("editor-source-name").textContent = editingSource ? sourceLabel(editingSource) : "";
  byId("editor-source-text").textContent = editingSource ? sourceText(editingSource) : "";
  editor.showModal();
}

byId("add-card").addEventListener("click", (event) => openEditor(null, event.currentTarget));
byId("add-slide-card").addEventListener("click", (event) => {
  if (!deck) return;
  const slide = deck.slides[slideIndex];
  openEditor(null, event.currentTarget, {
    deckName: deck.name,
    number: slideIndex + 1,
    title: slide.title,
    text: slide.text,
  });
});
byId("load-example").addEventListener("click", () => {
  cards = exampleCards.slice();
  saveCards();
  byId("add-card").focus();
  announce.textContent = "예시 카드 3장을 불러왔어요.";
});
byId("close-editor").addEventListener("click", () => editor.close());
editor.addEventListener("close", () => {
  if (editorTrigger?.isConnected) editorTrigger.focus();
  else if (editingIndex !== null) {
    const row = list.children[Math.min(editingIndex, cards.length - 1)];
    (row?.querySelector(".card-open") ?? byId("add-card")).focus();
  } else byId("add-card").focus();
});
titleInput.addEventListener("input", () => titleInput.setCustomValidity(""));
byId("card-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const title = titleInput.value.trim();
  if (!title) {
    titleInput.setCustomValidity("카드 제목을 입력해 주세요.");
    titleInput.reportValidity();
    return;
  }
  const card = { title, keywords: keywordsInput.value.trim() };
  if (editingSource) card.source = editingSource;
  if (editingIndex === null) cards.push(card);
  else cards[editingIndex] = card;
  saveCards();
  editor.close();
  announce.textContent = "카드를 저장했어요.";
});
byId("delete-card").addEventListener("click", () => {
  byId("confirm-delete").hidden = false;
  byId("cancel-delete").focus();
});
byId("cancel-delete").addEventListener("click", () => {
  byId("confirm-delete").hidden = true;
  byId("delete-card").focus();
});
byId("accept-delete").addEventListener("click", () => {
  if (editingIndex === null) return;
  cards.splice(editingIndex, 1);
  saveCards();
  editor.close();
  announce.textContent = "카드를 삭제했어요.";
});

function renderCue() {
  const card = cards[currentIndex];
  byId("cue-number").textContent = numberLabel(currentIndex);
  byId("cue-title").textContent = card.title;
  byId("cue-keywords").textContent = card.keywords;
  byId("cue-slide").hidden = !card.source;
  byId("cue-slide").textContent = card.source ? `PPT · 슬라이드 ${card.source.number}` : "";
  byId("cue-source").hidden = !card.source;
  byId("cue-source").open = false;
  byId("cue-source-text").textContent = card.source ? sourceText(card.source) : "";
  byId("position").textContent = `${currentIndex + 1} / ${cards.length}`;
  byId("progress").max = cards.length;
  byId("progress").value = currentIndex + 1;
  byId("previous").disabled = currentIndex === 0;
  byId("next").textContent = currentIndex === cards.length - 1 ? "마치기" : "다음";
}

function updateTimer() {
  const seconds = Math.floor((performance.now() - startedAt) / 1000);
  byId("timer").textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  byId("timer").dateTime = `PT${seconds}S`;
}

function showPrepare() {
  clearInterval(timerId);
  byId("present").hidden = true;
  byId("prepare").hidden = false;
  byId("start").focus();
}

function moveCue(direction) {
  const target = currentIndex + direction;
  if (target < 0 || target >= cards.length) return;
  currentIndex = target;
  renderCue();
  window.scrollTo({ top: 0, behavior: "instant" });
}

byId("start").addEventListener("click", () => {
  if (cards.length === 0) return;
  currentIndex = 0;
  startedAt = performance.now();
  renderCue();
  updateTimer();
  timerId = setInterval(updateTimer, 250);
  byId("prepare").hidden = true;
  byId("present").hidden = false;
  window.scrollTo({ top: 0, behavior: "instant" });
  byId("present-title").focus();
});
byId("exit").addEventListener("click", showPrepare);
byId("previous").addEventListener("click", () => moveCue(-1));
byId("next").addEventListener("click", () => {
  if (currentIndex === cards.length - 1) showPrepare();
  else moveCue(1);
});
document.addEventListener("keydown", (event) => {
  if (byId("present").hidden) return;
  if (event.key === "Escape") showPrepare();
  else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
    event.preventDefault();
    moveCue(event.key === "ArrowLeft" ? -1 : 1);
  }
});

try {
  const name = localStorage.getItem(sessionKey);
  if (name) openWorkspace(name);
} catch {
  // The start screen remains usable without persistent storage.
}
