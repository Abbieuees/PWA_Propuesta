"use strict";

/* =========================================================================
   PRESUPUESTO DE OBRA — app 100% local
   - Ningún dato sale de este dispositivo. No hay servidor, no hay analítica,
     no hay llamadas de red salvo para cargar los propios archivos de la app.
   - Todo se cifra con AES-256-GCM antes de guardarse en IndexedDB.
   - La clave de cifrado se deriva del PIN vía PBKDF2 (150,000 iteraciones)
     y solo vive en memoria mientras la app está desbloqueada.
   ========================================================================= */

const DB_NAME = "presupuesto-obra-db";
const STORE = "vault";
const RECORD_ID = "main";
const AUTO_LOCK_MS = 5 * 60 * 1000; // 5 minutos de inactividad

const UNITS = ["m2", "m3", "ml", "kg", "ton", "unidad", "litro", "lote", "viaje", "jornal"];
const CURRENCIES = {
  MXN: "es-MX", USD: "en-US", COP: "es-CO", ARS: "es-AR", CLP: "es-CL", PEN: "es-PE", GTQ: "es-GT",
};
const PALETTE = ["#1E3A5F", "#C24914", "#4A6741", "#8C8A7E", "#6B4226", "#2F5D6E", "#9A6708", "#5C4A72", "#3F5F3F", "#7A3B2E"];

let uidCounter = 0;
const nextId = () => `id-${Date.now()}-${uidCounter++}`;

function defaultData() {
  return {
    proyecto: "Mi Vivienda",
    areaM2: 120,
    contingencia: 10,
    currency: "MXN",
    categories: [
      { id: nextId(), name: "Preliminares", materials: [
        { id: nextId(), name: "Limpieza y trazo de terreno", unit: "m2", qty: 120, price: 25 },
      ]},
      { id: nextId(), name: "Cimentación", materials: [
        { id: nextId(), name: "Concreto para zapatas", unit: "m3", qty: 8, price: 2800 },
        { id: nextId(), name: 'Varilla 3/8"', unit: "kg", qty: 350, price: 22 },
        { id: nextId(), name: "Cimbra de madera", unit: "m2", qty: 40, price: 120 },
      ]},
      { id: nextId(), name: "Estructura", materials: [
        { id: nextId(), name: "Concreto para columnas y trabes", unit: "m3", qty: 12, price: 2900 },
        { id: nextId(), name: 'Varilla 3/8"', unit: "kg", qty: 600, price: 22 },
        { id: nextId(), name: "Losa de entrepiso", unit: "m2", qty: 120, price: 650 },
      ]},
      { id: nextId(), name: "Mampostería / Muros", materials: [
        { id: nextId(), name: "Block de concreto 15x20x40", unit: "unidad", qty: 2200, price: 14 },
        { id: nextId(), name: "Cemento gris", unit: "unidad", qty: 90, price: 210 },
        { id: nextId(), name: "Arena", unit: "m3", qty: 14, price: 450 },
      ]},
      { id: nextId(), name: "Techo / Cubierta", materials: [
        { id: nextId(), name: "Lámina galvanizada", unit: "m2", qty: 130, price: 280 },
        { id: nextId(), name: "Impermeabilizante", unit: "m2", qty: 130, price: 95 },
      ]},
      { id: nextId(), name: "Instalación Eléctrica", materials: [
        { id: nextId(), name: "Cable calibre 12", unit: "ml", qty: 250, price: 18 },
        { id: nextId(), name: "Centro de carga", unit: "unidad", qty: 1, price: 1800 },
      ]},
      { id: nextId(), name: "Instalación Hidrosanitaria", materials: [
        { id: nextId(), name: 'Tubería PVC 4"', unit: "ml", qty: 40, price: 95 },
        { id: nextId(), name: "Muebles sanitarios (WC, lavabo)", unit: "unidad", qty: 2, price: 2500 },
      ]},
      { id: nextId(), name: "Puertas y Ventanas", materials: [
        { id: nextId(), name: "Puerta de madera interior", unit: "unidad", qty: 6, price: 1800 },
        { id: nextId(), name: "Ventana de aluminio", unit: "unidad", qty: 8, price: 2200 },
      ]},
      { id: nextId(), name: "Acabados", materials: [
        { id: nextId(), name: "Piso cerámico", unit: "m2", qty: 110, price: 280 },
        { id: nextId(), name: "Pintura vinílica", unit: "litro", qty: 60, price: 180 },
      ]},
      { id: nextId(), name: "Mano de Obra", materials: [
        { id: nextId(), name: "Albañilería general", unit: "m2", qty: 120, price: 900 },
        { id: nextId(), name: "Instalaciones (electricista + plomero)", unit: "lote", qty: 1, price: 25000 },
      ]},
    ],
  };
}

/* ---------------------------- IndexedDB ---------------------------- */
function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "id" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function dbGet() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readonly");
    const req = tx.objectStore(STORE).get(RECORD_ID);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}
async function dbPut(record) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put({ id: RECORD_ID, ...record });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/* ---------------------------- Cifrado ---------------------------- */
const enc = new TextEncoder();
const dec = new TextDecoder();
const toB64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const fromB64 = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

async function deriveKey(pin, saltBytes) {
  const material = await crypto.subtle.importKey("raw", enc.encode(pin), { name: "PBKDF2" }, false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: saltBytes, iterations: 150000, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}
async function encryptJSON(obj, key) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(JSON.stringify(obj)));
  return { iv: toB64(iv), ciphertext: toB64(ct) };
}
async function decryptJSON(payload, key) {
  const iv = fromB64(payload.iv);
  const ct = fromB64(payload.ciphertext);
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ct);
  return JSON.parse(dec.decode(plain));
}

/* ---------------------------- Estado global ---------------------------- */
let sessionKey = null;   // CryptoKey en memoria, solo mientras está desbloqueado
let salt = null;         // sal (no secreta) guardada junto al blob cifrado
let state = null;        // presupuesto en claro, solo en memoria
let view = "resumen";
let openCats = {};
let saveTimer = null;
let lockTimer = null;

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

function money(n, currency) {
  const locale = CURRENCIES[currency] || "es-MX";
  try {
    return new Intl.NumberFormat(locale, { style: "currency", currency, maximumFractionDigits: 0 }).format(n || 0);
  } catch {
    return `$${Math.round(n || 0).toLocaleString()}`;
  }
}
function catTotal(cat) {
  return cat.materials.reduce((s, m) => s + (Number(m.qty) || 0) * (Number(m.price) || 0), 0);
}
function showToast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.remove("hidden");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => t.classList.add("hidden"), 2200);
}

/* ---------------------------- Guardado (debounced) ---------------------------- */
function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flushSave, 400);
}
async function flushSave() {
  clearTimeout(saveTimer);
  if (!sessionKey || !state) return;
  const payload = await encryptJSON(state, sessionKey);
  await dbPut({ salt: toB64(salt), ...payload });
}

/* ---------------------------- Lock / unlock flow ---------------------------- */
async function init() {
  registerServiceWorker();
  const record = await dbGet();
  if (!record) {
    showSetupScreen();
  } else {
    salt = fromB64(record.salt);
    showUnlockScreen();
  }
  wireLockScreenEvents(record);
}

function registerServiceWorker() {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("service-worker.js").catch(() => {});
  }
}

function showSetupScreen() {
  $("#lock-title").textContent = "Crea tu PIN";
  $("#lock-subtitle").textContent = "Protegerá tu presupuesto en este dispositivo";
  $("#pin-confirm-wrap").classList.remove("hidden");
  $("#unlock-btn").textContent = "Crear y continuar";
  $("#pin-input").focus();
}
function showUnlockScreen() {
  $("#lock-title").textContent = "Presupuesto de Obra";
  $("#lock-subtitle").textContent = "Ingresa tu PIN para desbloquear";
  $("#pin-confirm-wrap").classList.add("hidden");
  $("#unlock-btn").textContent = "Desbloquear";
  $("#pin-input").value = "";
  $("#pin-input").focus();
}

function wireLockScreenEvents(initialRecord) {
  let record = initialRecord;

  async function attempt() {
    const pin = $("#pin-input").value.trim();
    const errEl = $("#lock-error");
    errEl.classList.add("hidden");
    if (pin.length < 4) {
      errEl.textContent = "El PIN debe tener al menos 4 dígitos.";
      errEl.classList.remove("hidden");
      return;
    }

    if (!record) {
      // Primer uso: crear PIN
      const confirmPin = $("#pin-confirm-input").value.trim();
      if (pin !== confirmPin) {
        errEl.textContent = "Los dos PIN no coinciden.";
        errEl.classList.remove("hidden");
        return;
      }
      salt = crypto.getRandomValues(new Uint8Array(16));
      sessionKey = await deriveKey(pin, salt);
      state = defaultData();
      const payload = await encryptJSON(state, sessionKey);
      await dbPut({ salt: toB64(salt), ...payload });
      enterApp();
      return;
    }

    // Desbloqueo normal
    try {
      const key = await deriveKey(pin, salt);
      const decoded = await decryptJSON(record, key);
      sessionKey = key;
      state = decoded;
      enterApp();
    } catch (e) {
      errEl.textContent = "PIN incorrecto. Inténtalo de nuevo.";
      errEl.classList.remove("hidden");
      $("#pin-input").value = "";
      $("#pin-input").focus();
    }
  }

  $("#unlock-btn").addEventListener("click", attempt);
  $("#pin-input").addEventListener("keydown", (e) => { if (e.key === "Enter") attempt(); });
  $("#pin-confirm-input").addEventListener("keydown", (e) => { if (e.key === "Enter") attempt(); });

  window.__refreshLockRecord = async () => { record = await dbGet(); };
}

function enterApp() {
  $("#lock-screen").classList.add("hidden");
  $("#app-screen").classList.remove("hidden");
  populateCurrencySelect();
  bindAppEvents();
  render();
  resetAutoLockTimer();
}

async function lockNow() {
  await flushSave();
  sessionKey = null;
  state = null;
  clearTimeout(lockTimer);
  $("#app-screen").classList.add("hidden");
  $("#lock-screen").classList.remove("hidden");
  showUnlockScreen();
  if (window.__refreshLockRecord) window.__refreshLockRecord();
}

function resetAutoLockTimer() {
  clearTimeout(lockTimer);
  lockTimer = setTimeout(lockNow, AUTO_LOCK_MS);
}
["mousemove", "touchstart", "keydown", "click"].forEach((evt) =>
  document.addEventListener(evt, () => { if (sessionKey) resetAutoLockTimer(); }, { passive: true })
);
document.addEventListener("visibilitychange", () => {
  if (document.hidden && sessionKey) lockNow(); // bloquea al salir de la app
});

/* ---------------------------- Render ---------------------------- */
function populateCurrencySelect() {
  const sel = $("#f-currency");
  sel.innerHTML = Object.keys(CURRENCIES).map((c) => `<option value="${c}">${c}</option>`).join("");
}

function render() {
  if (!state) return;
  $("#f-proyecto").value = state.proyecto;
  $("#f-area").value = state.areaM2;
  $("#f-contingencia").value = state.contingencia;
  $("#f-currency").value = state.currency;

  const subtotal = state.categories.reduce((s, c) => s + catTotal(c), 0);
  const contingenciaMonto = subtotal * ((Number(state.contingencia) || 0) / 100);
  const total = subtotal + contingenciaMonto;
  const costoM2 = state.areaM2 > 0 ? total / state.areaM2 : 0;

  $("#out-costo-m2").textContent = money(costoM2, state.currency);
  $("#out-total").textContent = money(total, state.currency);

  renderLedger(subtotal, contingenciaMonto, total);
  renderChart(subtotal);
  renderCategories();
}

function renderLedger(subtotal, contingenciaMonto, total) {
  const el = $("#ledger");
  let html = `<div class="ledger-header"><span>Partida</span><span>%</span><span>Subtotal</span></div>`;
  state.categories.forEach((c, i) => {
    const t = catTotal(c);
    const pct = subtotal > 0 ? (t / subtotal) * 100 : 0;
    html += `<div class="ledger-row">
      <span class="name"><span class="swatch" style="background:${PALETTE[i % PALETTE.length]}"></span><span class="txt">${escapeHtml(c.name)}</span></span>
      <span class="pct">${pct.toFixed(0)}%</span>
      <span class="amt">${money(t, state.currency)}</span>
    </div>`;
  });
  html += `<div class="ledger-summary"><span>Subtotal materiales y mano de obra</span><span></span><span class="amt">${money(subtotal, state.currency)}</span></div>`;
  html += `<div class="ledger-summary"><span>Imprevistos (${state.contingencia}%)</span><span></span><span class="amt">${money(contingenciaMonto, state.currency)}</span></div>`;
  html += `<div class="ledger-total"><span>Total</span><span></span><span class="amt">${money(total, state.currency)}</span></div>`;
  el.innerHTML = html;
}

function renderChart(subtotal) {
  const el = $("#chart");
  const rows = state.categories
    .map((c, i) => ({ name: c.name, total: catTotal(c), color: PALETTE[i % PALETTE.length] }))
    .filter((r) => r.total > 0)
    .sort((a, b) => b.total - a.total);
  const max = rows.length ? rows[0].total : 1;
  el.innerHTML = rows.map((r) => `
    <div class="chart-row">
      <div class="chart-label"><span>${escapeHtml(r.name)}</span><span class="amt">${money(r.total, state.currency)}</span></div>
      <div class="chart-track"><div class="chart-fill" style="width:${(r.total / max) * 100}%;background:${r.color}"></div></div>
    </div>
  `).join("");
  $("#chart-card").style.display = rows.length ? "" : "none";
}

function renderCategories() {
  const el = $("#categories");
  el.innerHTML = state.categories.map((c, i) => {
    const isOpen = openCats[c.id] !== false;
    const t = catTotal(c);
    let matRows = c.materials.map((m) => `
      <div class="mat-row" data-cat="${c.id}" data-mat="${m.id}">
        <input class="mat-name" data-field="name" value="${escapeAttr(m.name)}" />
        <select data-field="unit">${UNITS.map((u) => `<option value="${u}" ${u === m.unit ? "selected" : ""}>${u}</option>`).join("")}</select>
        <input data-field="qty" type="number" inputmode="decimal" value="${m.qty}" />
        <input data-field="price" type="number" inputmode="decimal" value="${m.price}" />
        <span class="amt">${money((Number(m.qty) || 0) * (Number(m.price) || 0), state.currency)}</span>
        <button class="del" data-action="del-mat">✕</button>
      </div>
    `).join("");
    return `
      <div class="cat-card" data-cat="${c.id}">
        <div class="cat-head">
          <span class="chevron" data-action="toggle">${isOpen ? "▾" : "▸"}</span>
          <span class="swatch" style="background:${PALETTE[i % PALETTE.length]}"></span>
          <input class="cat-name" data-field="cat-name" value="${escapeAttr(c.name)}" />
          <span class="cat-total">${money(t, state.currency)}</span>
          <button class="del" data-action="del-cat">✕</button>
        </div>
        ${isOpen ? `<div class="cat-body">
          ${c.materials.length ? `<div class="mat-header"><span>Material</span><span>Unidad</span><span>Cant.</span><span>P. unit.</span><span>Subtotal</span><span></span></div>` : ""}
          ${matRows}
          <button class="add-mat-btn" data-action="add-mat">+ Agregar material</button>
        </div>` : ""}
      </div>
    `;
  }).join("");
}

function escapeHtml(s) { return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
function escapeAttr(s) { return escapeHtml(s); }

/* ---------------------------- Eventos ---------------------------- */
function bindAppEvents() {
  $("#f-proyecto").addEventListener("input", (e) => { state.proyecto = e.target.value; scheduleSave(); render(); });
  $("#f-area").addEventListener("input", (e) => { state.areaM2 = Number(e.target.value); scheduleSave(); render(); });
  $("#f-contingencia").addEventListener("input", (e) => { state.contingencia = Number(e.target.value); scheduleSave(); render(); });
  $("#f-currency").addEventListener("change", (e) => { state.currency = e.target.value; scheduleSave(); render(); });

  $$(".view-btn").forEach((btn) => btn.addEventListener("click", () => {
    view = btn.dataset.view;
    $$(".view-btn").forEach((b) => b.classList.toggle("active", b === btn));
    $("#view-resumen").classList.toggle("hidden", view !== "resumen");
    $("#view-detalle").classList.toggle("hidden", view !== "detalle");
  }));

  $("#btn-add-category").addEventListener("click", () => {
    state.categories.push({ id: nextId(), name: "Nueva partida", materials: [] });
    scheduleSave(); render();
  });

  $("#categories").addEventListener("click", (e) => {
    const card = e.target.closest(".cat-card");
    if (!card) return;
    const catId = card.dataset.cat;
    if (e.target.dataset.action === "toggle") {
      openCats[catId] = !(openCats[catId] !== false);
      render();
    } else if (e.target.dataset.action === "del-cat") {
      if (confirm("¿Eliminar esta partida y todos sus materiales?")) {
        state.categories = state.categories.filter((c) => c.id !== catId);
        scheduleSave(); render();
      }
    } else if (e.target.dataset.action === "add-mat") {
      const cat = state.categories.find((c) => c.id === catId);
      cat.materials.push({ id: nextId(), name: "Nuevo material", unit: "unidad", qty: 1, price: 0 });
      scheduleSave(); render();
    } else if (e.target.dataset.action === "del-mat") {
      const row = e.target.closest(".mat-row");
      const matId = row.dataset.mat;
      const cat = state.categories.find((c) => c.id === catId);
      cat.materials = cat.materials.filter((m) => m.id !== matId);
      scheduleSave(); render();
    }
  });

  $("#categories").addEventListener("input", (e) => {
    const card = e.target.closest(".cat-card");
    if (!card) return;
    const catId = card.dataset.cat;
    const cat = state.categories.find((c) => c.id === catId);
    if (e.target.dataset.field === "cat-name") {
      cat.name = e.target.value;
      scheduleSave();
      const totalEl = card.querySelector(".cat-total");
      if (totalEl) { /* no-op, total unaffected by name */ }
      return;
    }
    const row = e.target.closest(".mat-row");
    if (!row) return;
    const matId = row.dataset.mat;
    const mat = cat.materials.find((m) => m.id === matId);
    const field = e.target.dataset.field;
    mat[field] = field === "qty" || field === "price" ? Number(e.target.value) : e.target.value;
    scheduleSave();
    const amtEl = row.querySelector(".amt");
    amtEl.textContent = money((Number(mat.qty) || 0) * (Number(mat.price) || 0), state.currency);
    const catTotalEl = card.querySelector(".cat-total");
    catTotalEl.textContent = money(catTotal(cat), state.currency);
    if (view === "resumen") { /* se refresca al cambiar de vista */ }
    // Refrescar totales globales sin re-renderizar toda la lista (evita perder foco)
    refreshGlobalTotalsOnly();
  });

  $("#btn-lock").addEventListener("click", lockNow);

  $("#btn-export").addEventListener("click", exportBackup);
  $("#btn-import").addEventListener("click", () => $("#import-file-input").click());
  $("#import-file-input").addEventListener("change", importBackup);
}

function refreshGlobalTotalsOnly() {
  const subtotal = state.categories.reduce((s, c) => s + catTotal(c), 0);
  const contingenciaMonto = subtotal * ((Number(state.contingencia) || 0) / 100);
  const total = subtotal + contingenciaMonto;
  const costoM2 = state.areaM2 > 0 ? total / state.areaM2 : 0;
  $("#out-costo-m2").textContent = money(costoM2, state.currency);
  $("#out-total").textContent = money(total, state.currency);
  renderLedger(subtotal, contingenciaMonto, total);
  renderChart(subtotal);
}

/* ---------------------------- Respaldo cifrado (exportar / importar) ---------------------------- */
async function exportBackup() {
  if (!sessionKey || !state) return;
  const payload = await encryptJSON(state, sessionKey);
  const backup = { app: "presupuesto-obra", version: 1, salt: toB64(salt), ...payload };
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `presupuesto-respaldo-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  showToast("Respaldo cifrado descargado");
}

function importBackup(e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async () => {
    try {
      const backup = JSON.parse(reader.result);
      if (!backup.salt || !backup.iv || !backup.ciphertext) throw new Error("Archivo inválido");
      const pin = prompt("Ingresa el PIN con el que se generó este respaldo:");
      if (!pin) return;
      const importedSalt = fromB64(backup.salt);
      const key = await deriveKey(pin, importedSalt);
      const decoded = await decryptJSON(backup, key);
      // El respaldo restaurado se vuelve a cifrar con la clave de la sesión actual
      state = decoded;
      salt = importedSalt;
      sessionKey = key;
      await dbPut({ salt: toB64(salt), iv: backup.iv, ciphertext: backup.ciphertext });
      scheduleSave();
      render();
      alert("Respaldo restaurado. A partir de ahora, tu PIN de acceso es el que usaste para este respaldo.");
    } catch (err) {
      alert("No se pudo restaurar el respaldo: PIN incorrecto o archivo inválido.");
    } finally {
      e.target.value = "";
    }
  };
  reader.readAsText(file);
}

init();
