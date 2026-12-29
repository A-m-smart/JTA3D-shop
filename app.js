const PRODUCTS_CSV_URL =
  "https://docs.google.com/spreadsheets/d/e/2PACX-1vRo2ucGqVnspwVxCqV-XLdyxXW2uQVkSATqb0LJZt7JUTKSzVSAzxyh_sUFubY-gbQupU_dWuRTbuRf/pub?gid=0&single=true&output=csv";

const COLORS_CSV_URL =
  "https://docs.google.com/spreadsheets/d/e/2PACX-1vRo2ucGqVnspwVxCqV-XLdyxXW2uQVkSATqb0LJZt7JUTKSzVSAzxyh_sUFubY-gbQupU_dWuRTbuRf/pub?gid=1770507352&single=true&output=csv";

const FALLBACK_IMG =
  "https://placehold.co/600x600/1c1c1f/9ca3af?text=JTA+3D";

const tg = window.Telegram?.WebApp;
if (tg) {
  tg.ready();
  tg.expand();
}

let products = [];
let colors = [];
let favorites = new Set(JSON.parse(localStorage.getItem("jta3d_favs") || "[]"));
let showOnlyFavs = false;
let currentProduct = null;
let selectedColors = [];

const statusEl = document.getElementById("status");
const gridEl = document.getElementById("productsGrid");
const favFilterBtn = document.getElementById("favFilterBtn");
const favFilterIcon = document.getElementById("favFilterIcon");
const favCountEl = document.getElementById("favCount");

const modalOverlay = document.getElementById("modalOverlay");
const closeModalBtn = document.getElementById("closeModal");
const modalImg = document.getElementById("modalImg");
const modalTitle = document.getElementById("modalTitle");
const modalPrice = document.getElementById("modalPrice");
const modalWeight = document.getElementById("modalWeight");
const colorLimitHint = document.getElementById("colorLimitHint");
const colorsListEl = document.getElementById("colorsList");
const orderBtn = document.getElementById("orderBtn");

const confirmOverlay = document.getElementById("confirmOverlay");
const confirmSummary = document.getElementById("confirmSummary");
const cancelOrderBtn = document.getElementById("cancelOrderBtn");
const confirmOrderBtn = document.getElementById("confirmOrderBtn");

let pendingPayload = null;

function openConfirmModal(payload) {
  pendingPayload = payload;
  confirmSummary.innerHTML =
    `<strong>${payload.title}</strong> · ${payload.price} грн<br>` +
    `Кольори: ${payload.colors.join(", ")}`;
  confirmOverlay.classList.remove("hidden");
}

function closeConfirmModal() {
  confirmOverlay.classList.add("hidden");
  pendingPayload = null;
}

orderBtn.addEventListener("click", () => {
  if (!currentProduct || selectedColors.length === 0) return;

  const payload = {
    id: currentProduct.id,
    title: currentProduct.title,
    weightG: currentProduct.weightG,
    price: calcPrice(currentProduct),
    colors: selectedColors,
  };

  openConfirmModal(payload);
});

cancelOrderBtn.addEventListener("click", closeConfirmModal);
confirmOverlay.addEventListener("click", (e) => {
  if (e.target === confirmOverlay) closeConfirmModal();
});

confirmOrderBtn.addEventListener("click", () => {
  if (!pendingPayload) return;

  confirmOrderBtn.disabled = true;
  confirmOrderBtn.textContent = "Надсилаємо...";

  if (tg && tg.sendData) {
    tg.sendData(JSON.stringify(pendingPayload));
  } else {
    alert(
      `Тест у браузері (у Telegram Mini App закриється):\n` +
        `${pendingPayload.title} · ${pendingPayload.price} грн\n` +
        `Кольори: ${pendingPayload.colors.join(", ")}`
    );
    confirmOrderBtn.disabled = false;
    confirmOrderBtn.textContent = "Продовжити";
    closeConfirmModal();
    closeModal();
  }
});

// Простий CSV-парсер з підтримкою лапок
function parseCSV(text) {
  const rows = [];
  let row = [];
  let val = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        val += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        val += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        row.push(val.trim());
        val = "";
      } else if (ch === "\n") {
        row.push(val.trim());
        if (row.some((cell) => cell !== "")) rows.push(row);
        row = [];
        val = "";
      } else if (ch !== "\r") {
        val += ch;
      }
    }
  }
  row.push(val.trim());
  if (row.some((cell) => cell !== "")) rows.push(row);

  if (rows.length < 2) return [];
  const headers = rows[0].map((h) => h.trim());
  return rows.slice(1).map((r) => {
    const obj = {};
    headers.forEach((h, idx) => {
      obj[h] = r[idx] ?? "";
    });
    return obj;
  });
}

// Конвертація посилань Google Диску в прямі картинки
function resolveImageUrl(url) {
  if (!url) return FALLBACK_IMG;
  const trimmed = url.trim();
  const match =
    trimmed.match(/\/file\/d\/([a-zA-Z0-9_-]+)/) ||
    trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (match && match[1]) {
    return `https://drive.google.com/thumbnail?id=${match[1]}&sz=w1000`;
  }
  return trimmed;
}

function parseNumber(val) {
  const num = parseFloat(String(val).replace(",", "."));
  return Number.isFinite(num) ? num : 0;
}

function isTrue(val) {
  return String(val).trim().toLowerCase() === "true";
}

function saveFavorites() {
  localStorage.setItem("jta3d_favs", JSON.stringify([...favorites]));
  favCountEl.textContent = favorites.size;
}

function toggleFavorite(id, event) {
  event.stopPropagation();
  if (favorites.has(id)) {
    favorites.delete(id);
  } else {
    favorites.add(id);
  }
  saveFavorites();
  renderProducts();
}

function calcPrice(product) {
  return Math.round(product.weightG * product.pricePerG);
}

function renderProducts() {
  const list = showOnlyFavs
    ? products.filter((p) => favorites.has(p.id))
    : products;

  gridEl.innerHTML = "";

  if (list.length === 0) {
    statusEl.classList.remove("hidden");
    statusEl.textContent = showOnlyFavs
      ? "В обраному поки порожньо."
      : "Товарів поки немає.";
    return;
  }

  statusEl.classList.add("hidden");

  list.forEach((p) => {
    const isFav = favorites.has(p.id);
    const card = document.createElement("div");
    card.className = "card";
    card.innerHTML = `
      <div class="card-img-wrap">
        <img class="card-img" src="${p.image}" alt="${p.title}" loading="lazy" onerror="this.src='${FALLBACK_IMG}'" />
        <button class="fav-btn" aria-label="В обране">${isFav ? "❤️" : "🤍"}</button>
      </div>
      <div class="card-body">
        <div class="card-title">${p.title}</div>
        <div class="card-footer">
          <span class="price">${calcPrice(p)} грн</span>
          <span class="weight">${p.weightG} г</span>
        </div>
      </div>
    `;

    card.querySelector(".fav-btn").addEventListener("click", (e) =>
      toggleFavorite(p.id, e)
    );
    card.addEventListener("click", () => openModal(p));
    gridEl.appendChild(card);
  });
}

function openModal(product) {
  currentProduct = product;
  selectedColors = [];

  modalImg.src = product.image;
  modalImg.onerror = () => (modalImg.src = FALLBACK_IMG);
  modalTitle.textContent = product.title;
  modalPrice.textContent = `${calcPrice(product)} грн`;
  modalWeight.textContent = `${product.weightG} г · PLA`;

  const max = product.maxColors || 1;
  colorLimitHint.textContent = `до ${max} шт.`;

  renderColors(max);
  updateOrderButton();
  modalOverlay.classList.remove("hidden");
}

function renderColors(max) {
  colorsListEl.innerHTML = "";
  colors.forEach((c) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "color-chip";
    if (selectedColors.includes(c.name)) {
      btn.classList.add("selected");
    }
    btn.innerHTML = `
      <span class="color-dot" style="background:${c.hex}"></span>
      <span>${c.name}</span>
    `;
    btn.addEventListener("click", () => {
      if (selectedColors.includes(c.name)) {
        selectedColors = selectedColors.filter((name) => name !== c.name);
      } else if (selectedColors.length < max) {
        selectedColors.push(c.name);
      } else if (max === 1) {
        selectedColors = [c.name];
      }
      renderColors(max);
      updateOrderButton();
    });
    colorsListEl.appendChild(btn);
  });
}

function updateOrderButton() {
  orderBtn.disabled = selectedColors.length === 0;
  orderBtn.textContent =
    selectedColors.length > 0
      ? `Замовити · ${calcPrice(currentProduct)} грн`
      : "Оберіть хоча б 1 колір";
}

function closeModal() {
  modalOverlay.classList.add("hidden");
  currentProduct = null;
}

closeModalBtn.addEventListener("click", closeModal);
modalOverlay.addEventListener("click", (e) => {
  if (e.target === modalOverlay) closeModal();
});

orderBtn.addEventListener("click", () => {
  if (!currentProduct || selectedColors.length === 0) return;

  const payload = {
    id: currentProduct.id,
    title: currentProduct.title,
    weightG: currentProduct.weightG,
    price: calcPrice(currentProduct),
    colors: selectedColors,
  };

  if (tg && tg.sendData) {
    tg.sendData(JSON.stringify(payload));
  } else {
    alert(
      `Замовлення (тест у браузері):\n${payload.title}\nЦіна: ${payload.price} грн\nКольори: ${payload.colors.join(", ")}`
    );
  }
  closeModal();
});

favFilterBtn.addEventListener("click", () => {
  showOnlyFavs = !showOnlyFavs;
  favFilterBtn.classList.toggle("active", showOnlyFavs);
  favFilterIcon.textContent = showOnlyFavs ? "❤️" : "🤍";
  renderProducts();
});

async function init() {
  saveFavorites();
  try {
    const [prodRes, colRes] = await Promise.all([
      fetch(PRODUCTS_CSV_URL, { cache: "no-store" }),
      fetch(COLORS_CSV_URL, { cache: "no-store" }),
    ]);

    const [prodText, colText] = await Promise.all([
      prodRes.text(),
      colRes.text(),
    ]);

    products = parseCSV(prodText)
      .filter((row) => isTrue(row.active) && row.id && row.title)
      .map((row) => ({
        id: row.id,
        title: row.title,
        weightG: parseNumber(row.weightG),
        pricePerG: parseNumber(row.pricePerG),
        maxColors: Math.max(1, parseInt(row.maxColors, 10) || 1),
        image: resolveImageUrl(row.image),
      }));

    colors = parseCSV(colText)
      .filter((row) => isTrue(row.active) && row.name)
      .map((row) => ({
        name: row.name,
        hex: row.hex || "#888888",
      }));

    renderProducts();
  } catch (err) {
    console.error(err);
    statusEl.textContent = "Не вдалося завантажити каталог. Спробуй пізніше.";
  }
}

init();
