"use strict";

const legacySessionKey = "mallangcue.profile.v1";
const sessionKey = "mallangcue.session.v2";
const profilePrefix = "mallangcue.workspace.v1:";
const accountPrefix = "mallangcue.account.v1:";
const byId = (id) => document.getElementById(id);
const list = byId("card-list");
const editor = byId("editor");
const titleInput = byId("title-input");
const keywordsInput = byId("keywords-input");
const announce = byId("announce");
const warning = byId("storage-warning");
const nameInput = byId("profile-name");
const passwordInput = byId("profile-password");
const passwordConfirmation = byId("confirm-password");
const authSubmit = byId("auth-submit");
const authToggle = byId("auth-toggle");
const authMessage = byId("auth-message");

let profileName = "";
let signingUp = false;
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
    cards = workspace?.cards ?? [];
    deck = workspace?.deck ?? null;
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

function showAuthMessage(message = "") {
  authMessage.textContent = message;
  authMessage.hidden = !message;
}

function showAuthMode(register) {
  signingUp = register;
  const title = register ? "회원가입" : "로그인";
  byId("auth-title").textContent = title;
  byId("auth-prompt").textContent = register ? "이미 계정이 있나요?" : "처음 오셨나요?";
  authSubmit.textContent = title;
  authToggle.textContent = register ? "로그인" : "회원가입";
  passwordInput.autocomplete = register ? "new-password" : "current-password";
  passwordInput.placeholder = register ? "8자 이상 입력해 주세요" : "비밀번호를 입력해 주세요";
  passwordInput.value = "";
  passwordConfirmation.value = "";
  passwordConfirmation.required = register;
  byId("confirm-password-field").hidden = !register;
  showAuthMessage();
}

async function passwordHash(password, salt) {
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: Uint8Array.from(salt), iterations: 600000, hash: "SHA-256" },
    key, 256,
  );
  return Array.from(new Uint8Array(bits), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

authToggle.addEventListener("click", () => {
  showAuthMode(!signingUp);
  nameInput.focus();
});

byId("login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (authSubmit.disabled) return;
  const name = nameInput.value.trim();
  const password = passwordInput.value;
  if (!name) return showAuthMessage("닉네임을 입력해 주세요.");
  if (signingUp && password.length < 8) return showAuthMessage("비밀번호를 8자 이상 입력해 주세요.");
  if (signingUp && password !== passwordConfirmation.value) return showAuthMessage("비밀번호 확인이 일치하지 않아요.");
  if (!globalThis.crypto?.subtle) {
    showAuthMessage("이 화면에서는 계정을 사용할 수 없어요. 로컬 미리보기나 HTTPS에서 열어 주세요.");
    return;
  }
  showAuthMessage();
  authSubmit.disabled = true;
  authToggle.disabled = true;
  try {
    const accountKey = accountPrefix + name;
    const account = JSON.parse(localStorage.getItem(accountKey));
    if (signingUp) {
      if (account) return showAuthMessage("이미 가입한 닉네임이에요. 로그인해 주세요.");
      const salt = Array.from(crypto.getRandomValues(new Uint8Array(16)));
      const hash = await passwordHash(password, salt);
      if (localStorage.getItem(accountKey)) return showAuthMessage("이미 가입한 닉네임이에요. 로그인해 주세요.");
      localStorage.setItem(accountKey, JSON.stringify({ salt, hash }));
    } else {
      if (!account) return showAuthMessage("가입된 닉네임이 아니에요. 먼저 회원가입해 주세요.");
      if (await passwordHash(password, account.salt) !== account.hash) {
        return showAuthMessage("비밀번호가 맞지 않아요.");
      }
    }
    sessionStorage.setItem(sessionKey, name);
    openWorkspace(name);
    passwordInput.value = "";
    passwordConfirmation.value = "";
    byId("prepare-title").focus();
  } catch {
    showAuthMessage("계정을 저장하거나 열 수 없어요. 브라우저 저장 설정을 확인해 주세요.");
  } finally {
    authSubmit.disabled = false;
    authToggle.disabled = false;
  }
});
byId("login-form").addEventListener("input", () => showAuthMessage());
byId("logout").addEventListener("click", () => {
  importRequest++;
  try {
    sessionStorage.removeItem(sessionKey);
  } catch {
    // The current workspace can still be closed when browser storage is disabled.
  }
  profileName = "";
  cards = [];
  deck = null;
  byId("prepare").hidden = true;
  byId("login").hidden = false;
  showAuthMode(false);
  nameInput.value = "";
  nameInput.focus();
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
  syncEditorViewport();
}

function syncEditorViewport() {
  if (!editor.open || !window.visualViewport) return;
  const { height, offsetTop } = window.visualViewport;
  const keyboardOffset = Math.max(0, document.documentElement.clientHeight - height - offsetTop);
  editor.style.setProperty("--keyboard-offset", `${keyboardOffset}px`);
  editor.style.setProperty("--editor-viewport", `${height}px`);
}

window.visualViewport?.addEventListener("resize", syncEditorViewport);
window.visualViewport?.addEventListener("scroll", syncEditorViewport);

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
  const name = sessionStorage.getItem(sessionKey);
  if (name && localStorage.getItem(accountPrefix + name)) {
    openWorkspace(name);
  } else {
    const previousName = localStorage.getItem(legacySessionKey);
    if (previousName) {
      nameInput.value = previousName;
      if (!localStorage.getItem(accountPrefix + previousName)) {
        showAuthMode(true);
        showAuthMessage("같은 닉네임으로 가입하면 기존에 저장한 카드를 이어서 쓸 수 있어요.");
      }
    }
  }
} catch {
  // The start screen remains usable without persistent storage.
}
