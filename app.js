// === KONFIGURASI SUPABASE ===
const SUPABASE_URL = "https://elryetezemihnwgxxhnw.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_JcWgMRywT0LWdSO8HmYuyA_7duWutwk";

const ADMIN_HASH = "#admin";
const PICKUP_HASH = "#ambil";
const MAX_PHOTO_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
const DEFAULT_TALENT_ROLES = ["Director", "Produser", "Editor", "Videografer", "Soundman"];

// Daftar 13 Prefix Resmi — Panduan Kode Alat Selat Sunda Creative
const STANDARD_PREFIXES = [
  { prefix: "CAM", category: "Kamera" },
  { prefix: "LNS", category: "Lensa & Filter" },
  { prefix: "AUD", category: "Audio" },
  { prefix: "LGT", category: "Lighting" },
  { prefix: "GRP", category: "Grip & Support" },
  { prefix: "STB", category: "Stabilizer & Rig" },
  { prefix: "MON", category: "Monitor & Video" },
  { prefix: "PRJ", category: "Proyektor & Screening" },
  { prefix: "COM", category: "Komunikasi" },
  { prefix: "PWR", category: "Power & Listrik" },
  { prefix: "STR", category: "Storage & Media" },
  { prefix: "CBL", category: "Kabel & Adapter" },
  { prefix: "PRD", category: "Produserial" }
];

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

let currentUser = null;
let cachedLoans = [];
let cachedBatches = [];
let cachedEquipment = [];
let cachedReadyEquipment = [];
let cachedTalents = [];
let cachedUsers = [];
let cachedRedeemCodes = [];
let cachedRoles = [...DEFAULT_TALENT_ROLES];
let selectedLoanEquipmentIds = new Set();

// State kode redeem rahasia
let appliedRedeem = null; // { code, discount_type, discount_value }
let secretTapCount = 0;
let secretTapTimer = null;

// State modal & halaman ambil mandiri
let activeApprovalBatch = null;
let activeReturnBatch = null;
let activeSelfPickupToken = "";
let activeSelfPickupItems = [];

const photoStore = {
  approval: {},
  return: {},
  self: {}
};

let feedbackTimer = null;

// --- HELPER: ESCAPE HTML ---
function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// --- HELPER: URUTKAN ALAT BERDASARKAN KODE (NATURAL SORT) ---
function sortEquipmentByCode(list) {
  return [...(list || [])].sort((a, b) => {
    const codeA = String(a.code || "").trim();
    const codeB = String(b.code || "").trim();
    const cmp = codeA.localeCompare(codeB, "id", { numeric: true, sensitivity: "base" });
    if (cmp !== 0) return cmp;
    return String(a.name || "").localeCompare(String(b.name || ""), "id", { sensitivity: "base" });
  });
}

// --- HELPER: ANALISIS PREFIX & NOMOR URUT KODE ALAT ---
function parseEquipmentCode(code) {
  const clean = String(code || "").trim().toUpperCase();
  const match = clean.match(/^([A-Z]+)[-_]?(\d+)$/);
  if (!match) return null;
  const sep = clean.includes("-") ? "-" : (clean.includes("_") ? "_" : "-");
  return {
    prefix: match[1],
    sep,
    num: parseInt(match[2], 10),
    padLen: match[2].length
  };
}

function getCodePrefixStats(equipmentList) {
  const map = new Map();

  STANDARD_PREFIXES.forEach(p => {
    map.set(p.prefix, {
      prefix: p.prefix,
      category: p.category,
      sep: "-",
      count: 0,
      maxNum: 0,
      padLen: 2,
      lastCode: "-"
    });
  });

  (equipmentList || []).forEach(item => {
    const parsed = parseEquipmentCode(item.code);
    if (!parsed) return;
    if (!map.has(parsed.prefix)) {
      map.set(parsed.prefix, {
        prefix: parsed.prefix,
        category: item.category || "",
        sep: parsed.sep || "-",
        count: 0,
        maxNum: 0,
        padLen: Math.max(2, parsed.padLen),
        lastCode: "-"
      });
    }
    const stat = map.get(parsed.prefix);
    stat.count += 1;
    if (parsed.num >= stat.maxNum) {
      stat.maxNum = parsed.num;
      stat.lastCode = String(item.code || "").trim().toUpperCase();
      stat.sep = parsed.sep || stat.sep;
      stat.padLen = Math.max(stat.padLen, parsed.padLen);
    }
  });

  return Array.from(map.values()).map(stat => {
    const nextNum = String(stat.maxNum + 1).padStart(stat.padLen, "0");
    return {
      ...stat,
      nextCode: `${stat.prefix}${stat.sep}${nextNum}`
    };
  });
}

function applySuggestedCode(nextCode, categoryName) {
  const codeInput = document.getElementById("new-alat-code");
  const catInput = document.getElementById("new-alat-cat");
  if (codeInput) {
    codeInput.value = nextCode;
    codeInput.focus();
  }
  if (catInput && categoryName) {
    catInput.value = categoryName;
  }
  updateCodeGuideFeedback();
}

function renderCodeGuideChips() {
  const container = document.getElementById("code-guide-chips");
  if (!container) return;

  const stats = getCodePrefixStats(cachedEquipment);
  container.innerHTML = stats.map(s => `
    <button
      type="button"
      onclick="applySuggestedCode('${escapeHtml(s.nextCode)}', '${escapeHtml(s.category)}')"
      class="flex flex-col items-start gap-0.5 px-2.5 py-2 rounded-lg bg-ssc-black border border-white/15 hover:border-blue-400 hover:bg-blue-500/15 transition text-left"
    >
      <div class="w-full flex items-center justify-between gap-1">
        <span class="font-mono font-black text-white">${escapeHtml(s.prefix)}</span>
        <span class="text-emerald-300 font-bold">→ ${escapeHtml(s.nextCode)}</span>
      </div>
      <span class="text-[10px] text-blue-200/80 truncate w-full">${escapeHtml(s.category || "Lainnya")}</span>
      <span class="text-[10px] text-white/50">Terisi: ${s.count} • Akhir: ${escapeHtml(s.lastCode)}</span>
    </button>
  `).join("");
}

function updateCodeGuideFeedback() {
  const input = document.getElementById("new-alat-code");
  const fb = document.getElementById("code-guide-feedback");
  if (!input || !fb) return;

  const raw = input.value.trim().toUpperCase();
  if (!raw) {
    fb.classList.add("hidden");
    return;
  }

  fb.classList.remove(
    "hidden",
    "bg-rose-500/20", "border", "border-rose-400/40", "text-rose-200",
    "bg-blue-500/15", "border-blue-400/30", "text-blue-200",
    "bg-emerald-500/15", "border-emerald-400/30", "text-emerald-200"
  );

  const dup = cachedEquipment.find(item => String(item.code || "").trim().toUpperCase() === raw);
  if (dup) {
    fb.classList.add("bg-rose-500/20", "border", "border-rose-400/40", "text-rose-200");
    fb.innerHTML = `Kode <strong>${escapeHtml(raw)}</strong> sudah dipakai oleh <strong>${escapeHtml(dup.name)}</strong>. Gunakan kode lain agar tidak dobel.`;
    return;
  }

  const prefixMatch = raw.match(/^([A-Z]+)/);
  const typedPrefix = prefixMatch ? prefixMatch[1] : "";
  const stat = getCodePrefixStats(cachedEquipment).find(s => s.prefix === typedPrefix);

  if (stat) {
    fb.classList.add("bg-blue-500/15", "border", "border-blue-400/30", "text-blue-200");
    fb.innerHTML = `Kode tersedia. Prefix <strong>${escapeHtml(stat.prefix)}</strong> (${escapeHtml(stat.category || "-")}) sudah terisi <strong>${stat.count} alat</strong> (terakhir: <strong>${escapeHtml(stat.lastCode)}</strong>) • Saran berikutnya: <button type="button" onclick="applySuggestedCode('${escapeHtml(stat.nextCode)}', '${escapeHtml(stat.category)}')" class="underline font-bold text-emerald-300 hover:text-white">${escapeHtml(stat.nextCode)}</button>`;
  } else {
    fb.classList.add("bg-emerald-500/15", "border", "border-emerald-400/30", "text-emerald-200");
    fb.innerHTML = `Kode <strong>${escapeHtml(raw)}</strong> unik dan siap digunakan (belum ada di daftar).`;
  }
}

function updateEditCodeFeedback() {
  const id = Number(document.getElementById("edit-alat-id").value);
  const raw = document.getElementById("edit-alat-code").value.trim().toUpperCase();
  const fb = document.getElementById("edit-code-feedback");
  if (!fb) return;

  if (!raw) {
    fb.classList.add("hidden");
    return;
  }

  const dup = cachedEquipment.find(item => item.id !== id && String(item.code || "").trim().toUpperCase() === raw);
  fb.classList.remove("hidden", "text-rose-300", "text-emerald-300");
  if (dup) {
    fb.classList.add("text-rose-300");
    fb.textContent = `Kode "${raw}" sudah dipakai oleh "${dup.name}".`;
  } else {
    fb.classList.add("text-emerald-300");
    fb.textContent = `Kode "${raw}" tersedia.`;
  }
}

// --- HELPER: FORMAT RUPIAH ---
function formatRupiah(amount) {
  const num = Number(amount) || 0;
  return "Rp" + Math.max(0, Math.round(num)).toLocaleString("id-ID");
}

// --- HELPER: HITUNG DURASI SEWA (MINIMAL 1 HARI) ---
function calculateRentalDays(startIso, endIso) {
  if (!startIso || !endIso) return 1;
  const start = new Date(startIso + "T00:00:00");
  const end = new Date(endIso + "T00:00:00");
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 1;
  const diff = Math.round((end - start) / (1000 * 60 * 60 * 24)) + 1;
  return Math.max(1, diff);
}

// --- HELPER: NORMALISASI & VALIDASI URL ---
function normalizeUrl(url) {
  const clean = (url || "").trim();
  if (!clean) return "";
  if (/^javascript:/i.test(clean) || /^data:/i.test(clean)) return "";
  const withProtocol = /^https?:\/\//i.test(clean) ? clean : `https://${clean}`;
  try {
    const parsed = new URL(withProtocol);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.href;
    }
    return "";
  } catch {
    return "";
  }
}

// --- HELPER: ID BATCH & TOKEN UNIK ---
function generateBatchId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `batch-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function generateSecureToken() {
  const bytes = new Uint8Array(24);
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    crypto.getRandomValues(bytes);
    return Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
  }
  return `${Date.now().toString(16)}${Math.random().toString(16).slice(2)}${Math.random().toString(16).slice(2)}`;
}

function buildPickupUrl(token) {
  return `${window.location.origin}${window.location.pathname}#ambil?token=${encodeURIComponent(token)}`;
}

function normalizeWaNumber(phone) {
  const digits = String(phone || "").replace(/[^0-9]/g, "");
  if (!digits) return "";
  return digits.startsWith("0") ? "62" + digits.slice(1) : digits;
}

// --- HELPER: STORAGE FOTO ---
function extractStoragePath(publicUrl, bucketName = "foto-alat") {
  if (!publicUrl) return null;
  try {
    const marker = `/storage/v1/object/public/${bucketName}/`;
    const idx = publicUrl.indexOf(marker);
    if (idx === -1) return null;
    return decodeURIComponent(publicUrl.slice(idx + marker.length).split("?")[0]);
  } catch {
    return null;
  }
}

async function deletePhotosFromStorage(urls) {
  const paths = (urls || [])
    .map(u => extractStoragePath(u, "foto-alat"))
    .filter(Boolean);
  if (paths.length === 0) return;
  const { error } = await sb.storage.from("foto-alat").remove(paths);
  if (error) console.warn("Gagal menghapus file lama di storage:", error.message);
}

// --- HELPER: MANAJEMEN FILE FOTO PER ALAT ---
function clearPhotoStore(group) {
  const bucket = photoStore[group];
  if (!bucket) return;
  Object.values(bucket).forEach(entry => {
    if (entry?.previewUrl) URL.revokeObjectURL(entry.previewUrl);
  });
  photoStore[group] = {};
}

function handleBatchPhotoPick(event, group, loanId) {
  const file = event.target.files?.[0];
  if (!file) return;

  if (!file.type.startsWith("image/")) {
    alert("File harus berupa gambar (JPG, PNG, WebP, dll).");
    event.target.value = "";
    return;
  }
  if (file.size > MAX_PHOTO_SIZE_BYTES) {
    alert("Ukuran foto melebihi batas maksimal 10 MB.");
    event.target.value = "";
    return;
  }

  const prev = photoStore[group][loanId];
  if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);

  const previewUrl = URL.createObjectURL(file);
  photoStore[group][loanId] = { file, previewUrl };

  const sizeMb = (file.size / (1024 * 1024)).toFixed(2);
  const nameEl = document.getElementById(`${group}-photo-name-${loanId}`);
  const imgEl = document.getElementById(`${group}-photo-preview-${loanId}`);
  if (nameEl) {
    nameEl.textContent = `${file.name} (${sizeMb} MB → WebP)`;
    nameEl.classList.remove("hidden");
  }
  if (imgEl) {
    imgEl.src = previewUrl;
    imgEl.classList.remove("hidden");
  }
}

function renderPhotoPickerHtml(group, loanId, labelText) {
  return `
    <div class="space-y-1.5">
      <p class="text-[11px] font-bold uppercase text-blue-200">${escapeHtml(labelText)}</p>
      <div class="grid grid-cols-2 gap-2">
        <button type="button" onclick="document.getElementById('${group}-cam-${loanId}').click()" class="py-2 px-2.5 rounded-lg bg-white text-[#0f1d45] font-bold text-[11px] uppercase hover:bg-blue-100 transition">
          Buka Kamera HP
        </button>
        <button type="button" onclick="document.getElementById('${group}-gal-${loanId}').click()" class="py-2 px-2.5 rounded-lg bg-ssc-black border border-white/30 text-white font-bold text-[11px] uppercase hover:bg-white/10 transition">
          Pilih dari Galeri
        </button>
      </div>
      <input id="${group}-cam-${loanId}" type="file" accept="image/*" capture="environment" class="hidden" onchange="handleBatchPhotoPick(event, '${group}', ${loanId})" />
      <input id="${group}-gal-${loanId}" type="file" accept="image/*" class="hidden" onchange="handleBatchPhotoPick(event, '${group}', ${loanId})" />
      <div class="flex items-center gap-2">
        <img id="${group}-photo-preview-${loanId}" alt="Preview foto" class="hidden h-12 w-12 rounded object-cover border border-white/25" />
        <p id="${group}-photo-name-${loanId}" class="hidden text-[11px] text-emerald-300 break-all"></p>
      </div>
    </div>
  `;
}

async function convertToWebPAndUpload(file, prefix, folder = "") {
  if (file.size > MAX_PHOTO_SIZE_BYTES) {
    throw new Error("Ukuran foto melebihi batas maksimal 10 MB.");
  }

  const bitmap = await createImageBitmap(file);
  const maxWidth = 1280;
  let width = bitmap.width;
  let height = bitmap.height;

  if (width > maxWidth) {
    height = Math.round((height * maxWidth) / width);
    width = maxWidth;
  }

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(bitmap, 0, 0, width, height);
  if (typeof bitmap.close === "function") bitmap.close();

  const webpBlob = await new Promise(resolve =>
    canvas.toBlob(blob => resolve(blob), "image/webp", 0.75)
  );
  if (!webpBlob) throw new Error("Browser gagal mengonversi foto ke format WebP.");

  const randomSuffix = Math.random().toString(36).slice(2, 7);
  const cleanFolder = folder ? `${folder.replace(/\/+$/, "")}/` : "";
  const fileName = `${cleanFolder}${prefix}-${Date.now()}-${randomSuffix}.webp`;

  const { error } = await sb.storage
    .from("foto-alat")
    .upload(fileName, webpBlob, { contentType: "image/webp", upsert: false });

  if (error) throw new Error("Gagal upload foto: " + error.message);

  const { data } = sb.storage.from("foto-alat").getPublicUrl(fileName);
  return data.publicUrl;
}

// --- HELPER: DETEKSI LINK INSTAGRAM / WHATSAPP ---
function getTalentContactInfo(contact) {
  const clean = (contact || "").trim();
  if (clean.startsWith("@")) {
    const username = clean.slice(1).trim().replace(/[^a-zA-Z0-9._]/g, "");
    if (username) {
      return { label: `@${username}`, url: `https://instagram.com/${username}` };
    }
  }
  const digits = clean.replace(/[^0-9]/g, "");
  if (digits.length >= 8 && /^[\d+\-\s()]+$/.test(clean)) {
    return { label: clean, url: `https://wa.me/${normalizeWaNumber(clean)}` };
  }
  return { label: clean, url: null };
}

function formatTalentContact(contact) {
  const info = getTalentContactInfo(contact);
  if (info.url) {
    return `<a href="${escapeHtml(info.url)}" target="_blank" rel="noopener noreferrer" class="underline text-blue-300 hover:text-white font-semibold">${escapeHtml(info.label)}</a>`;
  }
  return `<span class="text-white font-semibold">${escapeHtml(info.label)}</span>`;
}

// --- HELPER: KALENDER FLATPICKR ---
let fpStart = null;
let fpEnd = null;

function initDatePickers() {
  if (typeof window.flatpickr !== "function") return;
  const startEl = document.getElementById("loan-start");
  const endEl = document.getElementById("loan-end");
  if (!startEl || !endEl || fpStart) return;

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const minLimit = new Date(today.getFullYear() - 5, today.getMonth(), today.getDate());
  const maxLimit = new Date(today.getFullYear() + 5, today.getMonth(), today.getDate());

  fpEnd = flatpickr(endEl, {
    dateFormat: "d/m/Y",
    allowInput: false,
    minDate: today,
    maxDate: maxLimit,
    defaultDate: today,
    onChange: function () {
      updateRentalSummary();
    }
  });

  fpStart = flatpickr(startEl, {
    dateFormat: "d/m/Y",
    allowInput: false,
    minDate: minLimit,
    maxDate: maxLimit,
    defaultDate: today,
    onChange: function (selectedDates) {
      if (selectedDates.length > 0) {
        const pickedStart = selectedDates[0];
        fpEnd.set("minDate", pickedStart);
        if (fpEnd.selectedDates[0] && fpEnd.selectedDates[0] < pickedStart) {
          fpEnd.setDate(pickedStart, true);
        }
      }
      updateRentalSummary();
    }
  });
}

function dmyToIso(dmyStr) {
  const parts = (dmyStr || "").split("/");
  if (parts.length !== 3) return "";
  return `${parts[2]}-${parts[1].padStart(2, "0")}-${parts[0].padStart(2, "0")}`;
}

function isoToDmy(isoStr) {
  if (!isoStr) return "-";
  const parts = String(isoStr).split("-");
  if (parts.length !== 3) return isoStr;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function getRemainingDaysInfo(endDateStr) {
  if (!endDateStr) return `<span class="text-white/50">-</span>`;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const endDate = new Date(endDateStr + "T00:00:00");
  if (Number.isNaN(endDate.getTime())) return `<span class="text-white/50">-</span>`;

  const diffDays = Math.round((endDate - today) / (1000 * 60 * 60 * 24));
  if (diffDays > 0) {
    return `<span class="inline-block px-2 py-0.5 rounded bg-blue-500/20 border border-blue-400/30 text-blue-200 font-bold">-${diffDays} day</span>`;
  } else if (diffDays === 0) {
    return `<span class="inline-block px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-amber-300 font-bold">0 day (Hari ini)</span>`;
  } else {
    return `<span class="inline-block px-2 py-0.5 rounded bg-rose-500/20 border border-rose-400/40 text-rose-300 font-bold">+${Math.abs(diffDays)} day (Lewat)</span>`;
  }
}

// --- CARA RAHASIA KODE REDEEM (5x KLIK JUDUL "SEWA ALAT.") ---
function handleSecretRedeemTrigger() {
  secretTapCount += 1;
  if (secretTapTimer) clearTimeout(secretTapTimer);

  if (secretTapCount >= 5) {
    secretTapCount = 0;
    const box = document.getElementById("redeem-secret-box");
    if (box) {
      box.classList.remove("hidden");
      const input = document.getElementById("redeem-code-input");
      if (input) input.focus();
    }
    return;
  }

  secretTapTimer = setTimeout(() => {
    secretTapCount = 0;
  }, 3000);
}

async function applyRedeemCode() {
  const input = document.getElementById("redeem-code-input");
  const feedback = document.getElementById("redeem-feedback");
  const btn = document.getElementById("redeem-apply-btn");
  const rawCode = (input?.value || "").trim().toUpperCase();

  if (!rawCode) {
    feedback.textContent = "Masukkan kode redeem terlebih dahulu.";
    feedback.className = "text-xs font-semibold text-amber-300";
    feedback.classList.remove("hidden");
    return;
  }

  btn.disabled = true;
  btn.textContent = "Cek...";

  try {
    const { data, error } = await sb.rpc("check_redeem_code", { p_code: rawCode });
    if (error) throw new Error(error.message);

    if (!data?.valid) {
      appliedRedeem = null;
      feedback.textContent = data?.message || "Kode tidak valid.";
      feedback.className = "text-xs font-semibold text-rose-300";
      feedback.classList.remove("hidden");
    } else {
      appliedRedeem = {
        code: data.code,
        discount_type: data.discount_type,
        discount_value: Number(data.discount_value) || 0
      };
      let desc = "Gratis 100%";
      if (appliedRedeem.discount_type === "percent") desc = `Diskon ${appliedRedeem.discount_value}%`;
      if (appliedRedeem.discount_type === "fixed") desc = `Potongan ${formatRupiah(appliedRedeem.discount_value)}`;

      feedback.textContent = `Kode ${appliedRedeem.code} aktif (${desc})!`;
      feedback.className = "text-xs font-semibold text-emerald-300";
      feedback.classList.remove("hidden");
    }
    updateRentalSummary();
  } catch (err) {
    feedback.textContent = "Gagal mengecek kode: " + err.message;
    feedback.className = "text-xs font-semibold text-rose-300";
    feedback.classList.remove("hidden");
  } finally {
    btn.disabled = false;
    btn.textContent = "Pakai";
  }
}

function clearAppliedRedeemCode(hideBox = false) {
  appliedRedeem = null;
  const input = document.getElementById("redeem-code-input");
  const feedback = document.getElementById("redeem-feedback");
  if (input) input.value = "";
  if (feedback) feedback.classList.add("hidden");
  if (hideBox) {
    document.getElementById("redeem-secret-box")?.classList.add("hidden");
  }
  updateRentalSummary();
}

function computeDiscount(subtotal, redeemObj) {
  if (!redeemObj || subtotal <= 0) return 0;
  if (redeemObj.discount_type === "free") return subtotal;
  if (redeemObj.discount_type === "percent") {
    const pct = Math.min(100, Math.max(0, Number(redeemObj.discount_value) || 0));
    return Math.round((subtotal * pct) / 100);
  }
  if (redeemObj.discount_type === "fixed") {
    return Math.min(subtotal, Math.max(0, Number(redeemObj.discount_value) || 0));
  }
  return 0;
}

function updateRentalSummary() {
  const startIso = dmyToIso(document.getElementById("loan-start")?.value || "");
  const endIso = dmyToIso(document.getElementById("loan-end")?.value || "");
  const days = calculateRentalDays(startIso, endIso);

  let dailyTotal = 0;
  cachedReadyEquipment.forEach(item => {
    if (selectedLoanEquipmentIds.has(item.id)) {
      dailyTotal += Number(item.price_per_day) || 0;
    }
  });

  const subtotal = dailyTotal * days;
  const discount = computeDiscount(subtotal, appliedRedeem);
  const finalTotal = Math.max(0, subtotal - discount);

  const elDays = document.getElementById("summary-days");
  const elRate = document.getElementById("summary-daily-rate");
  const elSub = document.getElementById("summary-subtotal");
  const elDiscRow = document.getElementById("summary-discount-row");
  const elDiscLabel = document.getElementById("summary-discount-label");
  const elDiscAmt = document.getElementById("summary-discount-amount");
  const elTotal = document.getElementById("summary-total");

  if (elDays) elDays.textContent = `${days} hari`;
  if (elRate) elRate.textContent = `${formatRupiah(dailyTotal)} / hari`;
  if (elSub) elSub.textContent = formatRupiah(subtotal);

  if (elDiscRow && appliedRedeem && discount > 0) {
    elDiscRow.classList.remove("hidden");
    elDiscLabel.textContent = `Diskon (${appliedRedeem.code})`;
    elDiscAmt.textContent = `-${formatRupiah(discount)}`;
  } else if (elDiscRow) {
    elDiscRow.classList.add("hidden");
  }

  if (elTotal) {
    elTotal.textContent = appliedRedeem && subtotal > 0 && finalTotal === 0
      ? "GRATIS (Rp0)"
      : formatRupiah(finalTotal);
  }
}

// --- HELPER: ROLE TALENT DINAMIS ---
async function loadTalentRoles() {
  const { data, error } = await sb
    .from("talent_roles")
    .select("name")
    .order("name", { ascending: true });

  if (!error && data && data.length > 0) {
    cachedRoles = data.map(r => r.name);
  } else {
    cachedRoles = [...DEFAULT_TALENT_ROLES];
  }
  syncRoleDropdowns();
  renderAdminRoleTags();
}

function syncRoleDropdowns() {
  const filterSelect = document.getElementById("filter-role");
  if (filterSelect) {
    const prev = filterSelect.value || "Semua";
    filterSelect.innerHTML = `<option value="Semua">Semua Role</option>` +
      cachedRoles.map(r => `<option value="${escapeHtml(r)}">${escapeHtml(r)}</option>`).join("");
    filterSelect.value = cachedRoles.includes(prev) ? prev : "Semua";
  }

  ["new-talent-role", "edit-talent-role"].forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    const prev = el.value;
    el.innerHTML = cachedRoles
      .map(r => `<option value="${escapeHtml(r)}">${escapeHtml(r)}</option>`)
      .join("");
    if (prev && cachedRoles.includes(prev)) el.value = prev;
  });
}

function renderAdminRoleTags() {
  const container = document.getElementById("admin-role-list");
  if (!container) return;
  container.innerHTML = cachedRoles.map((role, idx) => `
    <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-ssc-black border border-white/20 text-xs font-bold text-white">
      ${escapeHtml(role)}
      <button type="button" onclick="deleteTalentRole(${idx})" class="text-rose-300 hover:text-rose-100 font-black leading-none" title="Hapus role">×</button>
    </span>
  `).join("") || `<span class="text-xs text-white/50">Belum ada role.</span>`;
}

async function addTalentRole(e) {
  e.preventDefault();
  const input = document.getElementById("new-role-name");
  const roleName = (input.value || "").trim();
  if (!roleName) return;
  if (cachedRoles.some(r => r.toLowerCase() === roleName.toLowerCase())) {
    return alert("Role tersebut sudah ada.");
  }
  const { error } = await sb.from("talent_roles").insert([{ name: roleName }]);
  if (error) return alert("Gagal menambah role: " + error.message);
  input.value = "";
  await loadTalentRoles();
}

async function deleteTalentRole(idx) {
  const roleName = cachedRoles[idx];
  if (!roleName) return;
  if (!confirm(`Hapus role "${roleName}"? Data talent lama dengan role ini tetap tersimpan.`)) return;
  const { error } = await sb.from("talent_roles").delete().eq("name", roleName);
  if (error) return alert("Gagal menghapus role: " + error.message);
  await loadTalentRoles();
}

// --- NAVIGASI & ROUTING HASH ---
function switchPage(page, token = "") {
  const targetSection = document.getElementById(`page-${page}`);
  if (!targetSection) return;

  document.querySelectorAll(".page-section").forEach(el => el.classList.add("hidden"));
  targetSection.classList.remove("hidden");

  document.querySelectorAll(".nav-btn").forEach(btn => {
    btn.classList.remove("bg-white", "text-[#0f1d45]");
    btn.classList.add("bg-white/10", "text-white");
  });

  const activeBtn = document.getElementById(`nav-${page}`);
  if (activeBtn) {
    activeBtn.classList.remove("bg-white/10", "text-white");
    activeBtn.classList.add("bg-white", "text-[#0f1d45]");
  }

  const currentHashBase = (window.location.hash || "").split("?")[0].toLowerCase();
  if (page !== "admin" && page !== "ambil" && (currentHashBase === ADMIN_HASH || currentHashBase === PICKUP_HASH)) {
    history.replaceState(null, "", window.location.pathname + window.location.search);
  }

  if (page === "talent") {
    loadTalentRoles().then(renderTalents);
  }
  if (page === "alat") renderPublicEquipment();
  if (page === "pinjam") {
    initDatePickers();
    renderLoanEquipmentList();
  }
  if (page === "ambil") renderSelfPickupPage(token);
  if (page === "admin") renderAdminView();
}

function handleRouteFromUrl() {
  const rawHash = window.location.hash || "";
  const [hashPath, hashQuery] = rawHash.split("?");
  const lowerPath = hashPath.toLowerCase();

  if (lowerPath === ADMIN_HASH) {
    switchPage("admin");
  } else if (lowerPath === PICKUP_HASH) {
    const params = new URLSearchParams(hashQuery || "");
    switchPage("ambil", params.get("token") || "");
  } else {
    switchPage("beranda");
  }
}

window.addEventListener("hashchange", handleRouteFromUrl);

document.addEventListener("click", (e) => {
  if (e.target.classList.contains("modal-overlay")) {
    e.target.classList.add("hidden");
  }
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    document.querySelectorAll(".modal-overlay").forEach(m => m.classList.add("hidden"));
  }
});

// --- HALAMAN TALENT ---
async function renderTalents() {
  const filter = document.getElementById("filter-role").value;
  const list = document.getElementById("talent-list");

  let query = sb.from("talents").select("*").order("id", { ascending: false });
  if (filter !== "Semua") query = query.eq("role", filter);

  const { data, error } = await query;
  if (error || !data) {
    list.innerHTML = `<p class="text-sm text-rose-300">Gagal memuat data talent. Cek koneksi Supabase.</p>`;
    return;
  }

  list.innerHTML = data.map(t => {
    const contactInfo = getTalentContactInfo(t.contact);
    const portfolioUrl = normalizeUrl(t.portfolio_url);
    const targetUrl = portfolioUrl || contactInfo.url;
    const badgeLabel = portfolioUrl ? "Lihat Portofolio ↗" : (contactInfo.url ? "Buka Kontak ↗" : "");

    const cardContent = `
      <div class="flex items-center justify-between gap-2">
        <span class="inline-block text-[10px] font-black uppercase tracking-widest px-2.5 py-1 rounded bg-white text-[#0f1d45]">${escapeHtml(t.role)}</span>
        ${badgeLabel ? `<span class="text-[11px] font-bold text-blue-300">${escapeHtml(badgeLabel)}</span>` : ""}
      </div>
      <h3 class="text-lg font-extrabold tracking-tight text-white">${escapeHtml(t.name)}</h3>
      <p class="text-xs text-blue-200">Kontak: <span class="text-white font-semibold">${escapeHtml(contactInfo.label)}</span></p>
    `;

    if (targetUrl) {
      return `
        <a href="${escapeHtml(targetUrl)}" target="_blank" rel="noopener noreferrer" class="block bg-ssc-navy/70 border border-white/15 hover:border-white/50 hover:bg-ssc-navy transition rounded-xl p-5 space-y-2 cursor-pointer">
          ${cardContent}
        </a>
      `;
    }
    return `
      <div class="bg-ssc-navy/70 border border-white/15 rounded-xl p-5 space-y-2">
        ${cardContent}
      </div>
    `;
  }).join("") || `<p class="text-sm text-white/60">Belum ada talent untuk role ini.</p>`;
}

// --- HALAMAN STATUS ALAT (PUBLIK: URUT KODE, DENGAN ISI SET & HARGA / HARI) ---
async function renderPublicEquipment() {
  const tbody = document.getElementById("public-alat-list");
  const { data: equipment, error } = await sb
    .from("equipment")
    .select("id, code, name, category, status, set_contents, price_per_day")
    .order("id", { ascending: true });

  if (error || !equipment) {
    tbody.innerHTML = `<tr><td colspan="5" class="px-4 py-4 text-rose-300">Gagal memuat data alat.</td></tr>`;
    return;
  }

  tbody.innerHTML = sortEquipmentByCode(equipment).map(item => {
    let badge = "bg-white text-[#0f1d45]";
    if (item.status === "Tidak Tersedia" || item.status === "Dipinjam") {
      badge = "bg-white/10 text-blue-200 border border-white/25";
    } else if (item.status === "Maintenance") {
      badge = "bg-amber-500/20 text-amber-200 border border-amber-400/30";
    }

    const setHtml = item.set_contents
      ? `<p class="text-[11px] font-normal text-slate-400 leading-snug mt-0.5">${escapeHtml(item.set_contents)}</p>`
      : "";

    const priceHtml = Number(item.price_per_day) > 0
      ? `<span class="font-bold text-white">${formatRupiah(item.price_per_day)}</span><span class="text-[11px] text-slate-400">/hari</span>`
      : `<span class="text-xs text-slate-400">-</span>`;

    return `
      <tr>
        <td class="px-4 py-3 font-mono text-xs text-blue-200 align-top whitespace-nowrap">${escapeHtml(item.code)}</td>
        <td class="px-4 py-3 align-top">
          <div class="font-bold text-white">${escapeHtml(item.name)}</div>
          ${setHtml}
        </td>
        <td class="px-4 py-3 text-blue-100/80 align-top">${escapeHtml(item.category)}</td>
        <td class="px-4 py-3 whitespace-nowrap align-top">${priceHtml}</td>
        <td class="px-4 py-3 align-top"><span class="text-[11px] font-extrabold uppercase px-2.5 py-0.5 rounded-full ${badge}">${escapeHtml(item.status)}</span></td>
      </tr>
    `;
  }).join("") || `<tr><td colspan="5" class="px-4 py-4 text-white/60">Belum ada data alat.</td></tr>`;
}

// --- HALAMAN FORM SEWA (URUT KODE, MULTI ALAT, ISI SET, HARGA, REDEEM) ---
async function renderLoanEquipmentList() {
  const container = document.getElementById("loan-items-container");
  const { data, error } = await sb
    .from("equipment")
    .select("id, code, name, category, status, set_contents, price_per_day")
    .eq("status", "Ready")
    .order("id", { ascending: true });

  if (error) {
    cachedReadyEquipment = [];
    container.innerHTML = `<p class="text-xs text-rose-300 p-2">Gagal memuat daftar alat (cek koneksi Supabase).</p>`;
    updateLoanSelectedCount();
    updateRentalSummary();
    return;
  }

  cachedReadyEquipment = sortEquipmentByCode(data || []);
  const readySet = new Set(cachedReadyEquipment.map(item => item.id));
  selectedLoanEquipmentIds.forEach(id => {
    if (!readySet.has(id)) selectedLoanEquipmentIds.delete(id);
  });

  filterLoanCheckboxes();
  updateLoanSelectedCount();
  updateRentalSummary();
}

function filterLoanCheckboxes() {
  const container = document.getElementById("loan-items-container");
  const q = (document.getElementById("loan-item-search")?.value || "").trim().toLowerCase();

  if (cachedReadyEquipment.length === 0) {
    container.innerHTML = `<p class="text-xs text-white/60 p-2">Semua alat sedang tidak tersedia saat ini.</p>`;
    return;
  }

  const filtered = cachedReadyEquipment.filter(item => {
    if (!q) return true;
    return `${item.code} ${item.name} ${item.category} ${item.set_contents || ""}`.toLowerCase().includes(q);
  });

  if (filtered.length === 0) {
    container.innerHTML = `<p class="text-xs text-white/60 p-2">Tidak ada alat yang cocok dengan pencarian.</p>`;
    return;
  }

  container.innerHTML = filtered.map(item => {
    const checked = selectedLoanEquipmentIds.has(item.id);
    const setHtml = item.set_contents
      ? `<p class="text-[11px] text-slate-400 leading-snug mt-0.5">${escapeHtml(item.set_contents)}</p>`
      : "";
    const priceLabel = Number(item.price_per_day) > 0
      ? `${formatRupiah(item.price_per_day)}/hari`
      : "Rp0/hari";

    return `
      <label class="flex items-start gap-3 p-2.5 rounded-lg border transition cursor-pointer ${checked ? 'bg-blue-500/20 border-blue-400/60' : 'bg-ssc-navy/40 border-white/10 hover:border-white/30'}">
        <input type="checkbox" ${checked ? "checked" : ""} onchange="toggleLoanEquipment(${item.id}, this)" class="mt-0.5 h-4 w-4 accent-blue-400 shrink-0" />
        <div class="flex-1 min-w-0">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-2 min-w-0">
              <span class="font-mono text-[11px] text-blue-300 font-bold shrink-0">${escapeHtml(item.code)}</span>
              <span class="text-xs sm:text-sm font-bold text-white truncate">${escapeHtml(item.name)}</span>
            </div>
            <span class="text-[11px] font-bold text-emerald-300 shrink-0">${priceLabel}</span>
          </div>
          ${setHtml}
          <p class="text-[10px] text-blue-200/60 mt-0.5">${escapeHtml(item.category)}</p>
        </div>
      </label>
    `;
  }).join("");
}

function toggleLoanEquipment(id, checkbox) {
  if (checkbox.checked) {
    selectedLoanEquipmentIds.add(id);
  } else {
    selectedLoanEquipmentIds.delete(id);
  }
  const label = checkbox.closest("label");
  if (label) {
    label.classList.toggle("bg-blue-500/20", checkbox.checked);
    label.classList.toggle("border-blue-400/60", checkbox.checked);
    label.classList.toggle("bg-ssc-navy/40", !checkbox.checked);
    label.classList.toggle("border-white/10", !checkbox.checked);
  }
  updateLoanSelectedCount();
  updateRentalSummary();
}

function updateLoanSelectedCount() {
  const el = document.getElementById("loan-selected-count");
  if (el) el.textContent = `${selectedLoanEquipmentIds.size} alat dipilih`;
}

async function submitLoanRequest(e) {
  e.preventDefault();
  const btn = document.getElementById("loan-submit-btn");
  const selectedIds = Array.from(selectedLoanEquipmentIds);

  const startRaw = document.getElementById("loan-start").value;
  const endRaw = document.getElementById("loan-end").value;
  const startIso = dmyToIso(startRaw);
  const endIso = dmyToIso(endRaw);

  if (selectedIds.length === 0) return alert("Pilih minimal satu alat yang tersedia.");
  if (!startIso || !endIso) return alert("Pilih tanggal mulai sewa dan kembali dari kalender.");
  if (endIso < startIso) return alert("Tanggal kembali tidak boleh lebih awal dari tanggal mulai sewa!");

  btn.disabled = true;
  btn.textContent = "Memeriksa & Mengirim...";

  try {
    const { data: liveItems, error: liveErr } = await sb
      .from("equipment")
      .select("id, name, status, price_per_day")
      .in("id", selectedIds);

    if (liveErr) throw new Error(liveErr.message);

    const unavailable = (liveItems || []).filter(item => item.status !== "Ready");
    if (unavailable.length > 0) {
      await renderLoanEquipmentList();
      throw new Error(`Beberapa alat baru saja tidak tersedia: ${unavailable.map(u => u.name).join(", ")}.`);
    }

    const borrower = document.getElementById("loan-name").value.trim();
    const phone = document.getElementById("loan-phone").value.trim();
    const note = document.getElementById("loan-note").value.trim();
    const totalDays = calculateRentalDays(startIso, endIso);

    const dailyTotal = (liveItems || []).reduce((sum, item) => sum + (Number(item.price_per_day) || 0), 0);
    const subtotalPrice = dailyTotal * totalDays;

    // Jika ada kode redeem, hanguskan secara atomik di server
    let usedRedeemCode = null;
    let discountAmount = 0;
    if (appliedRedeem?.code) {
      const { data: consumed, error: redeemErr } = await sb.rpc("consume_redeem_code", {
        p_code: appliedRedeem.code,
        p_borrower: borrower
      });
      if (redeemErr || !consumed) {
        clearAppliedRedeemCode(false);
        throw new Error("Kode redeem sudah dipakai orang lain atau tidak valid. Silakan cek kembali total biaya sebelum mengirim ulang.");
      }
      usedRedeemCode = appliedRedeem.code;
      discountAmount = computeDiscount(subtotalPrice, appliedRedeem);
    }

    const finalPrice = Math.max(0, subtotalPrice - discountAmount);
    const batchId = generateBatchId();

    const rows = (liveItems || []).map(item => ({
      batch_id: batchId,
      borrower,
      phone,
      equipment_id: item.id,
      equipment_name: item.name,
      start_date: startIso,
      end_date: endIso,
      note,
      status: "Menunggu",
      daily_price: Number(item.price_per_day) || 0,
      total_days: totalDays,
      subtotal_price: subtotalPrice,
      discount_amount: discountAmount,
      final_price: finalPrice,
      redeem_code: usedRedeemCode
    }));

    const { error } = await sb.from("loans").insert(rows);
    if (error) throw new Error(error.message);

    e.target.reset();
    selectedLoanEquipmentIds.clear();
    clearAppliedRedeemCode(true);
    await renderLoanEquipmentList();

    if (fpStart && fpEnd) {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      fpStart.setDate(today, true);
      fpEnd.set("minDate", today);
      fpEnd.setDate(today, true);
    }
    updateRentalSummary();

    const fb = document.getElementById("loan-feedback");
    const priceText = finalPrice === 0 && usedRedeemCode ? "GRATIS (Rp0)" : formatRupiah(finalPrice);
    fb.textContent = `Pengajuan sewa untuk ${rows.length} alat (${totalDays} hari, Total: ${priceText}) berhasil dikirim! Menunggu persetujuan Owner/Moderator.`;
    fb.classList.remove("hidden");
    if (feedbackTimer) clearTimeout(feedbackTimer);
    feedbackTimer = setTimeout(() => fb.classList.add("hidden"), 7000);
  } catch (err) {
    alert("Gagal mengirim pengajuan: " + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = "Kirim Pengajuan Sewa";
  }
}

// --- HALAMAN AMBIL MANDIRI (#ambil?token=...) ---
async function renderSelfPickupPage(token) {
  activeSelfPickupToken = (token || "").trim();
  activeSelfPickupItems = [];
  clearPhotoStore("self");

  const loadingEl = document.getElementById("ambil-loading");
  const errorEl = document.getElementById("ambil-error");
  const errorMsg = document.getElementById("ambil-error-msg");
  const formEl = document.getElementById("ambil-form-wrap");
  const successEl = document.getElementById("ambil-success");

  loadingEl.classList.remove("hidden");
  errorEl.classList.add("hidden");
  formEl.classList.add("hidden");
  successEl.classList.add("hidden");

  if (!activeSelfPickupToken || activeSelfPickupToken.length < 16) {
    loadingEl.classList.add("hidden");
    errorMsg.textContent = "Link pengambilan tidak lengkap atau salah.";
    errorEl.classList.remove("hidden");
    return;
  }

  const { data, error } = await sb.rpc("get_self_pickup_batch", { p_token: activeSelfPickupToken });
  loadingEl.classList.add("hidden");

  if (error || !Array.isArray(data) || data.length === 0) {
    errorMsg.textContent = error
      ? "Gagal memeriksa link. Coba refresh halaman."
      : "Link tidak ditemukan, sudah pernah digunakan, atau sudah kedaluwarsa.";
    errorEl.classList.remove("hidden");
    return;
  }

  activeSelfPickupItems = data;
  const first = data[0];
  document.getElementById("ambil-borrower").textContent = first.borrower;
  document.getElementById("ambil-dates").textContent = `${isoToDmy(first.start_date)} s/d ${isoToDmy(first.end_date)}`;
  document.getElementById("ambil-note").textContent = first.note || "-";

  const listEl = document.getElementById("ambil-items-list");
  listEl.innerHTML = data.map(item => `
    <div class="bg-ssc-navy/70 border border-white/15 rounded-xl p-4 space-y-3">
      <div>
        <span class="font-mono text-[11px] font-bold text-blue-300">${escapeHtml(item.equipment_code)}</span>
        <h3 class="text-sm sm:text-base font-extrabold text-white">${escapeHtml(item.equipment_name)}</h3>
      </div>
      ${renderPhotoPickerHtml("self", item.id, "Foto Close-Up Kondisi Alat (Wajib)")}
    </div>
  `).join("");

  formEl.classList.remove("hidden");
}

async function submitSelfPickup(e) {
  e.preventDefault();
  const btn = document.getElementById("ambil-submit-btn");

  const missing = activeSelfPickupItems.filter(item => !photoStore.self[item.id]?.file);
  if (missing.length > 0) {
    return alert(`Masih ada alat yang belum difoto: ${missing.map(m => m.equipment_name).join(", ")}`);
  }

  btn.disabled = true;
  btn.textContent = "Mengompres WebP & Mengirim...";

  try {
    const uploadedPayload = [];
    for (const item of activeSelfPickupItems) {
      const url = await convertToWebPAndUpload(
        photoStore.self[item.id].file,
        `sebelum-${item.id}`,
        "mandiri"
      );
      uploadedPayload.push({ loan_id: item.id, photo_before_url: url });
    }

    const { error } = await sb.rpc("submit_self_pickup_photos", {
      p_token: activeSelfPickupToken,
      p_photos: uploadedPayload
    });
    if (error) throw new Error(error.message);

    clearPhotoStore("self");
    document.getElementById("ambil-form-wrap").classList.add("hidden");
    document.getElementById("ambil-success").classList.remove("hidden");
  } catch (err) {
    alert("Gagal menyimpan foto pengambilan: " + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = "Konfirmasi Ambil & Kirim Semua Foto";
  }
}

// --- SUPABASE AUTH ---
async function syncCurrentUserFromSession() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session?.user) {
    currentUser = null;
    return null;
  }

  const { data: profile, error } = await sb
    .from("admin_profiles")
    .select("username, role")
    .eq("id", session.user.id)
    .maybeSingle();

  if (error || !profile) {
    currentUser = null;
    return null;
  }

  currentUser = {
    id: session.user.id,
    email: session.user.email,
    username: profile.username,
    role: profile.role
  };
  return currentUser;
}

async function handleLogin(e) {
  e.preventDefault();
  const email = document.getElementById("login-user").value.trim();
  const password = document.getElementById("login-pass").value;
  const err = document.getElementById("login-error");

  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) {
    err.textContent = "Login gagal: email atau password salah.";
    err.classList.remove("hidden");
    return;
  }

  const profile = await syncCurrentUserFromSession();
  if (!profile) {
    await sb.auth.signOut();
    err.textContent = "Akun berhasil login, tapi belum terdaftar di tabel admin_profiles.";
    err.classList.remove("hidden");
    return;
  }

  err.classList.add("hidden");
  document.getElementById("login-pass").value = "";
  renderAdminView();
}

async function handleLogout() {
  await sb.auth.signOut();
  currentUser = null;
  cachedLoans = [];
  cachedBatches = [];
  cachedEquipment = [];
  cachedTalents = [];
  cachedUsers = [];
  cachedRedeemCodes = [];
  document.getElementById("admin-log-list").innerHTML = "";
  document.getElementById("admin-alat-list").innerHTML = "";
  document.getElementById("admin-redeem-list").innerHTML = "";
  document.getElementById("admin-talent-list").innerHTML = "";
  document.getElementById("admin-user-list").innerHTML = "";
  document.getElementById("login-user").value = "";
  document.getElementById("login-pass").value = "";
  renderAdminView();
}

async function renderAdminView() {
  const loginBox = document.getElementById("admin-login-box");
  const dash = document.getElementById("admin-dashboard");

  await syncCurrentUserFromSession();

  if (!currentUser) {
    loginBox.classList.remove("hidden");
    dash.classList.add("hidden");
    return;
  }
  loginBox.classList.add("hidden");
  dash.classList.remove("hidden");

  document.getElementById("active-user-name").textContent = currentUser.username;
  document.getElementById("active-user-role").textContent = currentUser.role;

  const userTabBtn = document.getElementById("tab-btn-users");
  if (currentUser.role === "Owner") {
    userTabBtn.classList.remove("hidden");
  } else {
    userTabBtn.classList.add("hidden");
    const usersPanel = document.getElementById("admin-tab-manage-users");
    if (usersPanel && !usersPanel.classList.contains("hidden")) {
      switchAdminTab("log");
    }
  }

  await loadTalentRoles();
  renderAdminEquipment();
  renderAdminLogs();
  renderAdminRedeemCodes();
  renderAdminTalents();
  if (currentUser.role === "Owner") {
    renderAdminUsers();
  }
}

function switchAdminTab(tab) {
  const panel = document.getElementById(`admin-tab-${tab}`);
  const active = document.querySelector(`[data-tab="${tab}"]`);
  if (!panel || !active) return;

  document.querySelectorAll(".admin-tab-panel").forEach(p => p.classList.add("hidden"));
  panel.classList.remove("hidden");

  document.querySelectorAll(".admin-tab-btn").forEach(b => {
    b.classList.remove("bg-white", "text-[#0f1d45]");
    b.classList.add("bg-ssc-navy", "text-white", "border", "border-white/20");
  });
  active.classList.remove("bg-ssc-navy", "text-white", "border", "border-white/20");
  active.classList.add("bg-white", "text-[#0f1d45]");
}

// --- MODERATOR: LOG SEWA ---
function groupLoansIntoBatches(loans) {
  const map = new Map();
  loans.forEach(l => {
    const key = l.batch_id || `legacy-${l.id}`;
    if (!map.has(key)) {
      map.set(key, {
        batchKey: key,
        borrower: l.borrower,
        phone: l.phone,
        note: l.note,
        start_date: l.start_date,
        end_date: l.end_date,
        total_days: l.total_days || calculateRentalDays(l.start_date, l.end_date),
        subtotal_price: l.subtotal_price || 0,
        discount_amount: l.discount_amount || 0,
        final_price: l.final_price || 0,
        redeem_code: l.redeem_code || "",
        maxId: l.id,
        items: []
      });
    }
    const batch = map.get(key);
    batch.items.push(l);
    if (l.id > batch.maxId) batch.maxId = l.id;
  });

  const list = Array.from(map.values());
  list.forEach(b => b.items.sort((a, z) => a.id - z.id));
  list.sort((a, z) => z.maxId - a.maxId);
  return list;
}

function getBatchOverallStatus(batch) {
  const statuses = new Set(batch.items.map(i => i.status));
  if (statuses.has("Menunggu")) return "Menunggu";
  if (statuses.has("Disetujui")) return "Disetujui";
  if (statuses.has("Dipinjam")) return "Dipinjam";
  if (statuses.has("Kembali")) return "Kembali";
  return "Ditolak";
}

async function renderAdminLogs() {
  const tbody = document.getElementById("admin-log-list");
  const { data, error } = await sb.from("loans").select("*").order("id", { ascending: false });
  if (error || !data) {
    tbody.innerHTML = `<tr><td colspan="5" class="px-4 py-4 text-rose-300">Gagal memuat log penyewaan.</td></tr>`;
    return;
  }

  cachedLoans = data;
  cachedBatches = groupLoansIntoBatches(data);

  tbody.innerHTML = cachedBatches.map((batch, bIdx) => {
    const overallStatus = getBatchOverallStatus(batch);
    const activeTokenItem = batch.items.find(i => i.status === "Disetujui" && i.pickup_token);

    const itemsHtml = batch.items.map(l => {
      const beforeUrl = normalizeUrl(l.photo_before_url);
      const afterUrl = normalizeUrl(l.photo_after_url);
      const links = [];
      if (beforeUrl) links.push(`<a href="${escapeHtml(beforeUrl)}" target="_blank" rel="noopener noreferrer" class="underline text-blue-300 hover:text-white">Sebelum</a>`);
      if (afterUrl) links.push(`<a href="${escapeHtml(afterUrl)}" target="_blank" rel="noopener noreferrer" class="underline text-emerald-300 hover:text-white">Sesudah</a>`);

      let tag = "";
      if (l.status === "Ditolak") {
        tag = `<span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 ml-1">Ditolak</span>`;
      } else if (l.status === "Disetujui") {
        tag = `<span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 ml-1">Menunggu Ambil</span>`;
      } else if (l.status === "Kembali") {
        const cClass = l.return_condition === "Aman" ? "text-emerald-300" : "text-amber-300";
        tag = `<span class="text-[10px] font-bold ${cClass} ml-1">• ${escapeHtml(l.return_condition || "Kembali")}</span>`;
      }

      const nameStyle = l.status === "Ditolak" ? "text-white/45 line-through" : "text-white font-semibold";
      return `
        <div class="py-1 border-b border-white/5 last:border-b-0">
          <div class="text-xs ${nameStyle}">${escapeHtml(l.equipment_name)}${tag}</div>
          ${links.length > 0 ? `<div class="text-[11px] flex gap-2 mt-0.5">${links.join(" • ")}</div>` : ""}
          ${l.return_note ? `<div class="text-[11px] text-white/60">Catatan kembali: ${escapeHtml(l.return_note)}</div>` : ""}
        </div>
      `;
    }).join("");

    let priceSummaryHtml = "";
    if (batch.subtotal_price > 0 || batch.redeem_code) {
      const redeemBadge = batch.redeem_code
        ? `<span class="inline-block text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 mt-1">Kode: ${escapeHtml(batch.redeem_code)} (-${formatRupiah(batch.discount_amount)})</span>`
        : "";
      priceSummaryHtml = `
        <div class="mt-1.5 text-[11px] text-blue-100/90">
          Total: <strong class="text-white">${batch.final_price === 0 && batch.redeem_code ? "GRATIS" : formatRupiah(batch.final_price)}</strong> (${batch.total_days} hari)
          ${redeemBadge ? `<div>${redeemBadge}</div>` : ""}
        </div>
      `;
    }

    let statusInfo = `<span class="text-xs font-extrabold uppercase">${escapeHtml(overallStatus === "Dipinjam" ? "Disewa" : overallStatus)}</span>`;
    if (overallStatus === "Dipinjam") {
      const sample = batch.items.find(i => i.status === "Dipinjam");
      statusInfo += `<div class="text-[11px] mt-1">${getRemainingDaysInfo(batch.end_date)}</div>`;
      if (sample?.handover_by) {
        statusInfo += `<div class="text-[11px] text-blue-200 mt-1">Serah terima: <strong class="text-white">${escapeHtml(sample.handover_by)}</strong></div>`;
      }
    } else if (overallStatus === "Disetujui") {
      statusInfo += `<div class="text-[11px] text-emerald-300 mt-1">Alat sudah dibooking, menunggu foto Ambil Mandiri.</div>`;
    } else if (overallStatus === "Kembali") {
      const sample = batch.items.find(i => i.status === "Kembali");
      if (sample?.received_by) {
        statusInfo += `<div class="text-[11px] text-blue-200 mt-1">Diterima: <strong class="text-white">${escapeHtml(sample.received_by)}</strong></div>`;
      }
    }

    let actions = `<span class="text-xs text-white/50">Selesai</span>`;
    if (overallStatus === "Menunggu") {
      actions = `
        <div class="flex flex-col gap-1.5">
          <button onclick="openApprovalModal(${bIdx}, 'new')" class="text-xs font-bold px-2.5 py-1.5 rounded bg-white text-[#0f1d45] hover:bg-blue-100">Proses / Setujui</button>
          <button onclick="rejectEntireBatch(${bIdx})" class="text-xs font-bold px-2.5 py-1 rounded border border-white/30 text-white hover:bg-rose-500/30">Tolak Semua</button>
        </div>
      `;
    } else if (overallStatus === "Disetujui") {
      actions = `
        <div class="flex flex-col gap-1.5">
          ${activeTokenItem ? `<button onclick="showExistingPickupLink(${bIdx})" class="text-xs font-bold px-2.5 py-1.5 rounded bg-emerald-500 text-black hover:bg-emerald-400">Link Ambil Mandiri</button>` : ""}
          <button onclick="openApprovalModal(${bIdx}, 'existing')" class="text-xs font-bold px-2.5 py-1.5 rounded bg-white text-[#0f1d45] hover:bg-blue-100">Upload Foto Admin</button>
          <button onclick="cancelApprovedBatch(${bIdx})" class="text-xs font-bold px-2.5 py-1 rounded bg-rose-500/20 border border-rose-400/40 text-rose-200 hover:bg-rose-500 hover:text-white">Batalkan</button>
        </div>
      `;
    } else if (overallStatus === "Dipinjam") {
      actions = `
        <div class="flex flex-col gap-1.5">
          <button onclick="openReturnModal(${bIdx})" class="text-xs font-bold px-2.5 py-1.5 rounded bg-blue-500 text-white hover:bg-blue-400">Tandai Kembali</button>
          <button onclick="cancelApprovedBatch(${bIdx})" class="text-xs font-bold px-2.5 py-1 rounded bg-rose-500/20 border border-rose-400/40 text-rose-200 hover:bg-rose-500 hover:text-white">Batalkan</button>
        </div>
      `;
    } else if (overallStatus === "Ditolak") {
      actions = `<span class="text-xs text-rose-300/80">Ditolak</span>`;
    }

    return `
      <tr>
        <td class="px-4 py-3 align-top">
          <div class="font-black text-white">${escapeHtml(batch.borrower)}</div>
          <div class="text-xs text-blue-200">${escapeHtml(batch.phone)}</div>
          <div class="text-[11px] text-white/70 mt-0.5">${escapeHtml(batch.note || "-")}</div>
          ${priceSummaryHtml}
          <div class="text-[10px] font-bold text-blue-300/80 mt-1 uppercase">${batch.items.length} alat dalam 1 pengajuan</div>
        </td>
        <td class="px-4 py-3 align-top min-w-[210px]">${itemsHtml}</td>
        <td class="px-4 py-3 align-top text-xs text-blue-200 whitespace-nowrap">${escapeHtml(isoToDmy(batch.start_date))}<br/>s/d ${escapeHtml(isoToDmy(batch.end_date))}</td>
        <td class="px-4 py-3 align-top">${statusInfo}</td>
        <td class="px-4 py-3 align-top min-w-[140px]">${actions}</td>
      </tr>
    `;
  }).join("") || `<tr><td colspan="5" class="px-4 py-4 text-white/60">Belum ada log penyewaan.</td></tr>`;
}

async function rejectEntireBatch(batchIdx) {
  const batch = cachedBatches[batchIdx];
  if (!batch) return;
  const pendingIds = batch.items.filter(i => i.status === "Menunggu").map(i => i.id);
  if (pendingIds.length === 0) return;
  if (!confirm(`Tolak semua pengajuan (${pendingIds.length} alat) dari "${batch.borrower}"?`)) return;
  const { error } = await sb.from("loans").update({ status: "Ditolak" }).in("id", pendingIds);
  if (error) return alert("Gagal menolak pengajuan: " + error.message);
  renderAdminLogs();
}

// --- MODAL PERSETUJUAN ---
async function openApprovalModal(batchIdx, modeType = "new") {
  const batch = cachedBatches[batchIdx];
  if (!batch) return;
  clearPhotoStore("approval");

  const targetStatus = modeType === "existing" ? "Disetujui" : "Menunggu";
  const targetItems = batch.items.filter(i => i.status === targetStatus);
  if (targetItems.length === 0) return;

  const eqIds = targetItems.map(i => i.equipment_id).filter(Boolean);
  const liveStatusMap = {};
  if (eqIds.length > 0) {
    const { data: eqRows } = await sb.from("equipment").select("id, status, code").in("id", eqIds);
    (eqRows || []).forEach(r => { liveStatusMap[r.id] = r; });
  }

  activeApprovalBatch = { batch, modeType, items: targetItems, liveStatusMap };
  document.getElementById("approval-modal-subtitle").textContent = modeType === "existing"
    ? "Serah Terima Langsung (Batalkan Link Mandiri)"
    : "Proses Pengajuan & Serah Terima";
  document.getElementById("approval-modal-title").textContent = modeType === "existing"
    ? "Upload Foto Kondisi Awal."
    : "Setujui Alat & Pilih Metode.";
  document.getElementById("approval-modal-borrower").textContent = `${batch.borrower} (${isoToDmy(batch.start_date)} s/d ${isoToDmy(batch.end_date)})`;

  const modeSection = document.getElementById("approval-mode-section");
  const directRadio = document.querySelector('input[name="approval-mode"][value="direct"]');
  if (directRadio) directRadio.checked = true;
  modeSection.classList.toggle("hidden", modeType === "existing");

  renderApprovalModalItems();
  onApprovalModeChange();
  document.getElementById("approval-modal").classList.remove("hidden");
}

function renderApprovalModalItems() {
  if (!activeApprovalBatch) return;
  const { items, modeType, liveStatusMap } = activeApprovalBatch;
  const listEl = document.getElementById("approval-items-list");

  listEl.innerHTML = items.map(item => {
    const eqInfo = liveStatusMap[item.equipment_id];
    const isUnavailable = modeType === "new" && (!eqInfo || eqInfo.status !== "Ready");
    const statusLabel = eqInfo ? eqInfo.status : "Tidak ditemukan";
    const codeLabel = eqInfo?.code || "-";

    return `
      <div class="rounded-xl border p-3.5 space-y-2.5 ${isUnavailable ? 'bg-rose-500/10 border-rose-400/30 opacity-75' : 'bg-ssc-black/60 border-white/15'}">
        <label class="flex items-start gap-2.5 ${isUnavailable || modeType === 'existing' ? 'cursor-default' : 'cursor-pointer'}">
          <input type="checkbox" id="approve-check-${item.id}" data-loan-id="${item.id}" class="approval-item-check mt-0.5 h-4 w-4 accent-blue-400 shrink-0" ${isUnavailable ? "disabled" : "checked"} ${modeType === "existing" ? "disabled" : ""} onchange="toggleApprovalItemPhoto(${item.id})" />
          <div class="flex-1">
            <div class="flex flex-wrap items-center gap-2">
              <span class="font-mono text-[11px] font-bold text-blue-300">${escapeHtml(codeLabel)}</span>
              <span class="text-sm font-bold text-white">${escapeHtml(item.equipment_name)}</span>
              ${isUnavailable ? `<span class="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-rose-500/30 text-rose-200">Status: ${escapeHtml(statusLabel)} → Auto Tolak</span>` : ""}
            </div>
            ${!isUnavailable && modeType === "new" ? `<p class="text-[11px] text-blue-200/70">Hilangkan centang jika alat ini mau ditolak (setujui sebagian).</p>` : ""}
          </div>
        </label>
        <div id="approval-photo-wrap-${item.id}" class="${isUnavailable ? 'hidden' : 'pt-1 border-t border-white/10'}">
          ${renderPhotoPickerHtml("approval", item.id, "Foto Close-Up Sebelum Disewa (Wajib)")}
        </div>
      </div>
    `;
  }).join("");
}

function getSelectedApprovalMode() {
  if (activeApprovalBatch?.modeType === "existing") return "direct";
  return document.querySelector('input[name="approval-mode"]:checked')?.value || "direct";
}

function onApprovalModeChange() {
  if (!activeApprovalBatch) return;
  const mode = getSelectedApprovalMode();
  const submitBtn = document.getElementById("approval-submit-btn");

  activeApprovalBatch.items.forEach(item => {
    const check = document.getElementById(`approve-check-${item.id}`);
    const wrap = document.getElementById(`approval-photo-wrap-${item.id}`);
    if (!wrap || !check) return;
    wrap.classList.toggle("hidden", mode === "self" || !check.checked);
  });

  if (mode === "self") {
    submitBtn.textContent = "Setujui & Buat Link Mandiri";
  } else {
    submitBtn.textContent = activeApprovalBatch.modeType === "existing"
      ? "Simpan Foto & Mulai Sewa"
      : "Setujui & Mulai Sewa";
  }
}

function toggleApprovalItemPhoto(loanId) {
  const mode = getSelectedApprovalMode();
  const check = document.getElementById(`approve-check-${loanId}`);
  const wrap = document.getElementById(`approval-photo-wrap-${loanId}`);
  if (wrap && check) wrap.classList.toggle("hidden", mode === "self" || !check.checked);
}

function closeApprovalModal() {
  clearPhotoStore("approval");
  activeApprovalBatch = null;
  document.getElementById("approval-modal").classList.add("hidden");
}

async function submitApprovalModal(e) {
  e.preventDefault();
  if (!activeApprovalBatch) return;

  const btn = document.getElementById("approval-submit-btn");
  const mode = getSelectedApprovalMode();
  const { batch, modeType, items } = activeApprovalBatch;

  const approvedItems = [];
  const rejectedItems = [];
  items.forEach(item => {
    const check = document.getElementById(`approve-check-${item.id}`);
    if (check && check.checked) approvedItems.push(item);
    else rejectedItems.push(item);
  });

  if (approvedItems.length === 0) {
    if (!confirm("Tidak ada alat yang dicentang. Tolak semua alat di pengajuan ini?")) return;
    const { error } = await sb.from("loans").update({ status: "Ditolak" }).in("id", rejectedItems.map(i => i.id));
    if (error) return alert("Gagal menolak: " + error.message);
    closeApprovalModal();
    renderAdminLogs();
    return;
  }

  if (mode === "direct") {
    const missing = approvedItems.filter(item => !photoStore.approval[item.id]?.file);
    if (missing.length > 0) {
      return alert(`Wajib unggah 1 foto close-up per alat yang disetujui. Belum difoto: ${missing.map(m => m.equipment_name).join(", ")}`);
    }
  }

  btn.disabled = true;
  btn.textContent = mode === "self" ? "Membuat Link..." : "Mengompres WebP & Menyimpan...";
  const uploadedUrls = [];

  try {
    if (modeType === "new") {
      const checkIds = approvedItems.map(i => i.equipment_id).filter(Boolean);
      const { data: freshEq, error: freshErr } = await sb.from("equipment").select("id, name, status").in("id", checkIds);
      if (freshErr) throw new Error(freshErr.message);
      const conflict = (freshEq || []).filter(eq => eq.status !== "Ready");
      if (conflict.length > 0) {
        throw new Error(`Alat sudah tidak Ready: ${conflict.map(c => c.name).join(", ")}.`);
      }
    }

    if (rejectedItems.length > 0 && modeType === "new") {
      const { error: rejErr } = await sb.from("loans").update({ status: "Ditolak" }).in("id", rejectedItems.map(i => i.id));
      if (rejErr) throw new Error("Gagal menolak sebagian alat: " + rejErr.message);
    }

    if (mode === "self") {
      const token = generateSecureToken();
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

      const { error: updErr } = await sb.from("loans").update({
        status: "Disetujui",
        pickup_token: token,
        pickup_token_expires_at: expiresAt
      }).in("id", approvedItems.map(i => i.id));
      if (updErr) throw new Error(updErr.message);

      for (const item of approvedItems) {
        if (!item.equipment_id) continue;
        await sb.from("equipment").update({
          status: "Tidak Tersedia",
          note: `Dibooking (Menunggu Ambil Mandiri) oleh ${batch.borrower}`
        }).eq("id", item.equipment_id);
      }

      const pickupBatchCopy = {
        borrower: batch.borrower,
        phone: batch.phone,
        itemNames: approvedItems.map(i => i.equipment_name)
      };

      closeApprovalModal();
      renderAdminLogs();
      renderAdminEquipment();
      openPickupLinkModal(token, pickupBatchCopy);
    } else {
      for (const item of approvedItems) {
        const photoUrl = await convertToWebPAndUpload(photoStore.approval[item.id].file, `sebelum-${item.id}`);
        uploadedUrls.push(photoUrl);

        const { error: updErr } = await sb.from("loans").update({
          status: "Dipinjam",
          photo_before_url: photoUrl,
          handover_by: currentUser.username,
          picked_up_at: new Date().toISOString(),
          pickup_token: null,
          pickup_token_expires_at: null
        }).eq("id", item.id);
        if (updErr) throw new Error(updErr.message);

        if (item.equipment_id) {
          await sb.from("equipment").update({
            status: "Tidak Tersedia",
            note: `Disewa oleh ${batch.borrower}`
          }).eq("id", item.equipment_id);
        }
      }

      closeApprovalModal();
      renderAdminLogs();
      renderAdminEquipment();
    }
  } catch (err) {
    if (uploadedUrls.length > 0) await deletePhotosFromStorage(uploadedUrls);
    alert("Gagal memproses persetujuan: " + err.message);
  } finally {
    btn.disabled = false;
    onApprovalModeChange();
  }
}

// --- MODAL LINK AMBIL MANDIRI ---
function showExistingPickupLink(batchIdx) {
  const batch = cachedBatches[batchIdx];
  if (!batch) return;
  const approvedItems = batch.items.filter(i => i.status === "Disetujui" && i.pickup_token);
  if (approvedItems.length === 0) return alert("Token ambil mandiri tidak ditemukan.");
  openPickupLinkModal(approvedItems[0].pickup_token, {
    borrower: batch.borrower,
    phone: batch.phone,
    itemNames: approvedItems.map(i => i.equipment_name)
  });
}

function openPickupLinkModal(token, info) {
  const url = buildPickupUrl(token);
  document.getElementById("pickup-link-input").value = url;
  document.getElementById("pickup-link-copied").classList.add("hidden");
  const waNumber = normalizeWaNumber(info.phone);
  const msg = `Halo ${info.borrower}, pengajuan sewa alat Selat Sunda Creative (${info.itemNames.join(", ")}) sudah disetujui.\n\nKarena ambil mandiri, wajib upload 1 foto close-up per alat lewat link sekali pakai ini sebelum alat dibawa:\n${url}`;
  const waBtn = document.getElementById("pickup-link-wa-btn");
  waBtn.href = waNumber ? `https://wa.me/${waNumber}?text=${encodeURIComponent(msg)}` : "#";
  document.getElementById("pickup-link-modal").classList.remove("hidden");
}

function closePickupLinkModal() {
  document.getElementById("pickup-link-modal").classList.add("hidden");
}

async function copyPickupLink() {
  const input = document.getElementById("pickup-link-input");
  const copied = document.getElementById("pickup-link-copied");
  try {
    await navigator.clipboard.writeText(input.value);
  } catch {
    input.select();
    document.execCommand("copy");
  }
  copied.classList.remove("hidden");
}

async function cancelApprovedBatch(batchIdx) {
  const batch = cachedBatches[batchIdx];
  if (!batch) return;
  const activeItems = batch.items.filter(i => i.status === "Dipinjam" || i.status === "Disetujui");
  if (activeItems.length === 0) return;
  if (!confirm(`Batalkan persetujuan ${activeItems.length} alat di batch ini?`)) return;

  const photosToDelete = activeItems.map(i => i.photo_before_url).filter(Boolean);
  if (photosToDelete.length > 0) await deletePhotosFromStorage(photosToDelete);

  const { error } = await sb.from("loans").update({
    status: "Menunggu",
    photo_before_url: null,
    pickup_token: null,
    pickup_token_expires_at: null,
    handover_by: null,
    picked_up_at: null
  }).in("id", activeItems.map(i => i.id));
  if (error) return alert("Gagal membatalkan persetujuan: " + error.message);

  const eqIds = activeItems.map(i => i.equipment_id).filter(Boolean);
  if (eqIds.length > 0) {
    await sb.from("equipment").update({ status: "Ready", note: `Persetujuan dibatalkan oleh ${currentUser.username}` }).in("id", eqIds);
  }
  renderAdminLogs();
  renderAdminEquipment();
}

// --- MODAL PENGEMBALIAN ---
function openReturnModal(batchIdx) {
  const batch = cachedBatches[batchIdx];
  if (!batch) return;
  const borrowedItems = batch.items.filter(i => i.status === "Dipinjam");
  if (borrowedItems.length === 0) return;

  clearPhotoStore("return");
  activeReturnBatch = { batch, items: borrowedItems };
  document.getElementById("return-modal-title").textContent = `Terima ${borrowedItems.length} Alat (${batch.borrower})`;
  document.getElementById("return-receiver-name").textContent = `${currentUser.username} (${currentUser.role})`;

  document.getElementById("return-items-list").innerHTML = borrowedItems.map(item => {
    const beforeUrl = normalizeUrl(item.photo_before_url);
    return `
      <div class="bg-ssc-black/60 border border-white/15 rounded-xl p-3.5 space-y-2.5">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <strong class="text-sm text-white">${escapeHtml(item.equipment_name)}</strong>
          ${beforeUrl ? `<a href="${escapeHtml(beforeUrl)}" target="_blank" rel="noopener noreferrer" class="text-[11px] font-bold underline text-blue-300 hover:text-white">Lihat Foto Sebelum ↗</a>` : ""}
        </div>
        <div>
          <label class="block text-[11px] font-bold uppercase text-blue-200 mb-1">Kondisi Pengembalian</label>
          <select id="return-cond-${item.id}" class="w-full bg-ssc-navy border border-white/20 rounded-lg px-2.5 py-2 text-xs text-white">
            <option value="Aman">Aman &amp; Lengkap (Kembali Ready)</option>
            <option value="Rusak Ringan">Rusak Ringan (Masuk Maintenance)</option>
            <option value="Rusak Berat">Rusak Berat (Masuk Maintenance)</option>
            <option value="Kurang / Hilang">Kurang / Hilang (Masuk Maintenance)</option>
          </select>
        </div>
        ${renderPhotoPickerHtml("return", item.id, "Foto Close-Up Sesudah Kembali (Wajib)")}
        <div>
          <input id="return-note-${item.id}" type="text" placeholder="Catatan alat ini (opsional)" class="w-full bg-ssc-navy border border-white/20 rounded-lg px-2.5 py-2 text-xs text-white" />
        </div>
      </div>
    `;
  }).join("");

  document.getElementById("return-modal").classList.remove("hidden");
}

function closeReturnModal() {
  clearPhotoStore("return");
  activeReturnBatch = null;
  document.getElementById("return-modal").classList.add("hidden");
}

async function submitReturnVerification(e) {
  e.preventDefault();
  if (!activeReturnBatch) return;
  const btn = document.getElementById("return-submit-btn");
  const { items } = activeReturnBatch;

  const missing = items.filter(item => !photoStore.return[item.id]?.file);
  if (missing.length > 0) {
    return alert(`Wajib upload 1 foto close-up sesudah untuk setiap alat. Belum difoto: ${missing.map(m => m.equipment_name).join(", ")}`);
  }

  btn.disabled = true;
  btn.textContent = "Menyimpan Semua...";
  const uploadedUrls = [];

  try {
    for (const item of items) {
      const condition = document.getElementById(`return-cond-${item.id}`).value;
      const note = document.getElementById(`return-note-${item.id}`).value.trim();
      const photoAfterUrl = await convertToWebPAndUpload(photoStore.return[item.id].file, `sesudah-${item.id}`);
      uploadedUrls.push(photoAfterUrl);

      const { error } = await sb.from("loans").update({
        status: "Kembali",
        return_condition: condition,
        return_note: note,
        received_by: currentUser.username,
        photo_after_url: photoAfterUrl,
        returned_at: new Date().toISOString()
      }).eq("id", item.id);
      if (error) throw new Error(error.message);

      if (item.equipment_id) {
        const nextEquipStatus = condition === "Aman" ? "Ready" : "Maintenance";
        const nextNote = condition === "Aman"
          ? `Kembali Aman — diterima ${currentUser.username}`
          : `Perlu cek (${condition}) — diterima ${currentUser.username}`;
        await sb.from("equipment").update({ status: nextEquipStatus, note: nextNote }).eq("id", item.equipment_id);
      }
    }

    closeReturnModal();
    renderAdminLogs();
    renderAdminEquipment();
  } catch (err) {
    if (uploadedUrls.length > 0) await deletePhotosFromStorage(uploadedUrls);
    alert("Gagal menyimpan verifikasi pengembalian: " + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = "Simpan & Terima Semua";
  }
}

// --- MODERATOR: KELOLA ALAT (URUT KODE + ANTI-DOBEL) ---
async function addEquipment(e) {
  e.preventDefault();
  const code = document.getElementById("new-alat-code").value.trim().toUpperCase();
  const dup = cachedEquipment.find(item => String(item.code || "").trim().toUpperCase() === code);
  if (dup) {
    updateCodeGuideFeedback();
    return alert(`Kode "${code}" sudah dipakai oleh "${dup.name}". Tidak boleh dobel kode.`);
  }

  const { error } = await sb.from("equipment").insert([{
    code,
    name: document.getElementById("new-alat-name").value.trim(),
    category: document.getElementById("new-alat-cat").value.trim(),
    price_per_day: Number(document.getElementById("new-alat-price").value) || 0,
    set_contents: document.getElementById("new-alat-set").value.trim() || null,
    status: "Ready",
    note: "Ditambahkan oleh " + currentUser.username
  }]);
  if (error) return alert("Gagal menambah alat: " + error.message);
  e.target.reset();
  updateCodeGuideFeedback();
  renderAdminEquipment();
}

async function setEquipmentStatus(id, status) {
  const { error } = await sb.from("equipment").update({ status }).eq("id", id);
  if (error) return alert("Gagal mengubah status alat: " + error.message);
  renderAdminEquipment();
}

function openEditEquipmentModal(id) {
  const item = cachedEquipment.find(e => e.id === id);
  if (!item) return;

  document.getElementById("edit-alat-id").value = item.id;
  document.getElementById("edit-alat-code").value = item.code || "";
  document.getElementById("edit-alat-name").value = item.name || "";
  document.getElementById("edit-alat-set").value = item.set_contents || "";
  document.getElementById("edit-alat-cat").value = item.category || "";
  document.getElementById("edit-alat-price").value = Number(item.price_per_day) || 0;
  document.getElementById("edit-alat-status").value = item.status || "Ready";
  document.getElementById("edit-alat-note").value = item.note || "";
  document.getElementById("edit-code-feedback")?.classList.add("hidden");
  document.getElementById("edit-alat-modal").classList.remove("hidden");
}

function closeEditEquipmentModal() {
  document.getElementById("edit-alat-modal").classList.add("hidden");
}

async function submitEditEquipment(e) {
  e.preventDefault();
  const btn = document.getElementById("edit-alat-btn");
  const id = Number(document.getElementById("edit-alat-id").value);
  const newCode = document.getElementById("edit-alat-code").value.trim().toUpperCase();

  const dup = cachedEquipment.find(item => item.id !== id && String(item.code || "").trim().toUpperCase() === newCode);
  if (dup) {
    updateEditCodeFeedback();
    return alert(`Kode "${newCode}" sudah dipakai oleh "${dup.name}". Tidak boleh dobel kode.`);
  }

  btn.disabled = true;
  btn.textContent = "Menyimpan...";

  try {
    const { error } = await sb.from("equipment").update({
      code: newCode,
      name: document.getElementById("edit-alat-name").value.trim(),
      set_contents: document.getElementById("edit-alat-set").value.trim() || null,
      category: document.getElementById("edit-alat-cat").value.trim(),
      price_per_day: Number(document.getElementById("edit-alat-price").value) || 0,
      status: document.getElementById("edit-alat-status").value,
      note: document.getElementById("edit-alat-note").value.trim()
    }).eq("id", id);

    if (error) throw new Error(error.message);
    closeEditEquipmentModal();
    renderAdminEquipment();
  } catch (err) {
    alert("Gagal update alat: " + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = "Simpan";
  }
}

async function deleteEquipment(id) {
  const item = cachedEquipment.find(e => e.id === id);
  if (!confirm(`Hapus alat "${item ? item.name : "ini"}" dari inventaris?`)) return;
  const { error } = await sb.from("equipment").delete().eq("id", id);
  if (error) return alert("Gagal menghapus alat: " + error.message);
  renderAdminEquipment();
}

async function renderAdminEquipment() {
  const tbody = document.getElementById("admin-alat-list");
  const { data, error } = await sb.from("equipment").select("*").order("id", { ascending: true });
  if (error || !data) {
    tbody.innerHTML = `<tr><td colspan="6" class="px-4 py-4 text-rose-300">Gagal memuat inventaris.</td></tr>`;
    return;
  }

  cachedEquipment = sortEquipmentByCode(data);
  renderCodeGuideChips();
  updateCodeGuideFeedback();

  tbody.innerHTML = cachedEquipment.map(e => {
    const statusBadge = e.status === "Ready"
      ? "bg-white text-[#0f1d45]"
      : (e.status === "Maintenance"
          ? "bg-amber-500/20 text-amber-200 border border-amber-400/30"
          : "bg-white/10 text-blue-200 border border-white/25");

    const setHtml = e.set_contents
      ? `<div class="text-[11px] font-normal text-slate-400">${escapeHtml(e.set_contents)}</div>`
      : "";
    const noteHtml = e.note
      ? `<div class="text-[10px] font-normal text-blue-200/60 mt-0.5">Internal: ${escapeHtml(e.note)}</div>`
      : "";

    return `
      <tr>
        <td class="px-4 py-3 font-mono text-xs text-blue-200 align-top whitespace-nowrap">${escapeHtml(e.code)}</td>
        <td class="px-4 py-3 align-top">
          <div class="font-semibold text-white">${escapeHtml(e.name)}</div>
          ${setHtml}
          ${noteHtml}
        </td>
        <td class="px-4 py-3 text-xs text-blue-100/80 align-top">${escapeHtml(e.category)}</td>
        <td class="px-4 py-3 text-xs font-bold text-emerald-300 whitespace-nowrap align-top">${formatRupiah(e.price_per_day)}</td>
        <td class="px-4 py-3 align-top">
          <span class="text-[11px] font-extrabold uppercase px-2.5 py-0.5 rounded-full whitespace-nowrap ${statusBadge}">${escapeHtml(e.status)}</span>
        </td>
        <td class="px-4 py-3 align-top">
          <div class="flex flex-wrap items-center gap-1.5">
            <button onclick="setEquipmentStatus(${e.id}, 'Ready')" class="text-[11px] font-bold px-2.5 py-1 rounded ${e.status === 'Ready' ? 'bg-white text-[#0f1d45]' : 'border border-white/30 text-white hover:bg-white hover:text-[#0f1d45]'} transition">Ready</button>
            <button onclick="setEquipmentStatus(${e.id}, 'Tidak Tersedia')" class="text-[11px] font-bold px-2.5 py-1 rounded ${e.status === 'Tidak Tersedia' ? 'bg-blue-400 text-[#0f1d45]' : 'border border-blue-300/40 text-blue-200 hover:bg-blue-400 hover:text-[#0f1d45]'} transition">Tidak Tersedia</button>
            <button onclick="setEquipmentStatus(${e.id}, 'Maintenance')" class="text-[11px] font-bold px-2.5 py-1 rounded ${e.status === 'Maintenance' ? 'bg-amber-400 text-black' : 'border border-amber-400/40 text-amber-200 hover:bg-amber-400 hover:text-black'} transition">Maint.</button>
            <button onclick="openEditEquipmentModal(${e.id})" class="text-xs font-bold text-blue-300 hover:underline ml-2">Edit</button>
            <button onclick="deleteEquipment(${e.id})" class="text-xs font-bold text-rose-300 hover:underline ml-1">Hapus</button>
          </div>
        </td>
      </tr>
    `;
  }).join("") || `<tr><td colspan="6" class="px-4 py-4 text-white/60">Belum ada inventaris alat.</td></tr>`;
}

// --- MODERATOR: KELOLA KODE REDEEM ---
function toggleRedeemValueInput() {
  const type = document.getElementById("new-redeem-type").value;
  const valInput = document.getElementById("new-redeem-value");
  if (type === "free") {
    valInput.value = "100";
    valInput.disabled = true;
    valInput.placeholder = "Gratis 100%";
  } else if (type === "percent") {
    valInput.disabled = false;
    valInput.max = "100";
    valInput.placeholder = "Persen (1-100)";
  } else {
    valInput.disabled = false;
    valInput.removeAttribute("max");
    valInput.placeholder = "Nominal Rp (cth: 50000)";
  }
}

function generateRandomRedeemInput() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let rand = "";
  for (let i = 0; i < 6; i++) {
    rand += chars[Math.floor(Math.random() * chars.length)];
  }
  document.getElementById("new-redeem-code").value = `SSC-${rand}`;
}

async function addRedeemCode(e) {
  e.preventDefault();
  const code = document.getElementById("new-redeem-code").value.trim().toUpperCase();
  const type = document.getElementById("new-redeem-type").value;
  const value = type === "free" ? 100 : (Number(document.getElementById("new-redeem-value").value) || 0);

  if (!code) return alert("Isi kode redeem.");
  if (type === "percent" && (value < 1 || value > 100)) return alert("Nilai persen harus antara 1 sampai 100.");
  if (type === "fixed" && value < 1) return alert("Nilai potongan nominal harus lebih dari 0.");

  const { error } = await sb.from("redeem_codes").insert([{
    code,
    discount_type: type,
    discount_value: value,
    created_by: currentUser.username
  }]);
  if (error) return alert("Gagal membuat kode redeem: " + error.message);

  e.target.reset();
  toggleRedeemValueInput();
  renderAdminRedeemCodes();
}

async function deleteRedeemCode(id, code) {
  if (!confirm(`Hapus kode redeem "${code}"?`)) return;
  const { error } = await sb.from("redeem_codes").delete().eq("id", id);
  if (error) return alert("Gagal menghapus kode: " + error.message);
  renderAdminRedeemCodes();
}

async function renderAdminRedeemCodes() {
  const tbody = document.getElementById("admin-redeem-list");
  if (!tbody) return;

  const { data, error } = await sb.from("redeem_codes").select("*").order("id", { ascending: false });
  if (error || !data) {
    tbody.innerHTML = `<tr><td colspan="5" class="px-4 py-4 text-rose-300">Gagal memuat kode redeem. Pastikan SQL tabel redeem_codes sudah dijalankan di Supabase.</td></tr>`;
    return;
  }

  cachedRedeemCodes = data;
  tbody.innerHTML = data.map(r => {
    let typeLabel = "Gratis 100%";
    if (r.discount_type === "percent") typeLabel = `Diskon ${r.discount_value}%`;
    if (r.discount_type === "fixed") typeLabel = `Potongan ${formatRupiah(r.discount_value)}`;

    const statusBadge = r.is_used
      ? `<span class="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-white/10 text-slate-400 border border-white/15">Sudah Dipakai</span>`
      : `<span class="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">Aktif (1x Pakai)</span>`;

    const usedInfo = r.is_used
      ? `${escapeHtml(r.used_by || "-")}`
      : `<span class="text-white/40">-</span>`;

    return `
      <tr>
        <td class="px-4 py-3 font-mono font-bold text-white">${escapeHtml(r.code)}</td>
        <td class="px-4 py-3 text-xs text-blue-200">${escapeHtml(typeLabel)}</td>
        <td class="px-4 py-3">${statusBadge}</td>
        <td class="px-4 py-3 text-xs text-blue-100/80">${usedInfo}</td>
        <td class="px-4 py-3">
          <button onclick="deleteRedeemCode(${r.id}, '${escapeHtml(r.code)}')" class="text-xs font-bold text-rose-300 hover:underline">Hapus</button>
        </td>
      </tr>
    `;
  }).join("") || `<tr><td colspan="5" class="px-4 py-4 text-white/60">Belum ada kode redeem.</td></tr>`;
}

// --- MODERATOR: KELOLA TALENT ---
async function addTalent(e) {
  e.preventDefault();
  const { error } = await sb.from("talents").insert([{
    name: document.getElementById("new-talent-name").value.trim(),
    role: document.getElementById("new-talent-role").value,
    contact: document.getElementById("new-talent-contact").value.trim(),
    portfolio_url: normalizeUrl(document.getElementById("new-talent-portfolio").value)
  }]);
  if (error) return alert("Gagal menambah talent: " + error.message);
  e.target.reset();
  renderAdminTalents();
}

function openEditTalentModal(id) {
  const t = cachedTalents.find(item => item.id === id);
  if (!t) return;
  syncRoleDropdowns();
  document.getElementById("edit-talent-id").value = t.id;
  document.getElementById("edit-talent-name").value = t.name || "";
  document.getElementById("edit-talent-role").value = t.role || cachedRoles[0] || "";
  document.getElementById("edit-talent-contact").value = t.contact || "";
  document.getElementById("edit-talent-portfolio").value = t.portfolio_url || "";
  document.getElementById("edit-talent-modal").classList.remove("hidden");
}

function closeEditTalentModal() {
  document.getElementById("edit-talent-modal").classList.add("hidden");
}

async function submitEditTalent(e) {
  e.preventDefault();
  const btn = document.getElementById("edit-talent-btn");
  const id = Number(document.getElementById("edit-talent-id").value);
  btn.disabled = true;
  btn.textContent = "Menyimpan...";
  try {
    const { error } = await sb.from("talents").update({
      name: document.getElementById("edit-talent-name").value.trim(),
      role: document.getElementById("edit-talent-role").value,
      contact: document.getElementById("edit-talent-contact").value.trim(),
      portfolio_url: normalizeUrl(document.getElementById("edit-talent-portfolio").value)
    }).eq("id", id);
    if (error) throw new Error(error.message);
    closeEditTalentModal();
    renderAdminTalents();
  } catch (err) {
    alert("Gagal update talent: " + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = "Simpan";
  }
}

async function deleteTalent(id) {
  const t = cachedTalents.find(item => item.id === id);
  if (!confirm(`Hapus talent "${t ? t.name : "ini"}"?`)) return;
  const { error } = await sb.from("talents").delete().eq("id", id);
  if (error) return alert("Gagal menghapus talent: " + error.message);
  renderAdminTalents();
}

async function renderAdminTalents() {
  const container = document.getElementById("admin-talent-list");
  const { data, error } = await sb.from("talents").select("*").order("id", { ascending: false });
  if (error || !data) {
    container.innerHTML = `<p class="text-sm text-rose-300">Gagal memuat data talent.</p>`;
    return;
  }

  cachedTalents = data;
  container.innerHTML = data.map(t => {
    const pUrl = normalizeUrl(t.portfolio_url);
    const portfolioHtml = pUrl
      ? `<a href="${escapeHtml(pUrl)}" target="_blank" rel="noopener noreferrer" class="text-xs font-semibold text-emerald-300 underline hover:text-white ml-2">Portofolio ↗</a>`
      : `<span class="text-[11px] text-white/40 ml-2">(Belum ada link portofolio)</span>`;

    return `
      <div class="flex flex-wrap items-center justify-between gap-2 bg-ssc-navy/70 border border-white/15 rounded-lg px-4 py-3 text-sm">
        <div>
          <strong>${escapeHtml(t.name)}</strong>
          <span class="text-blue-200 text-xs font-bold uppercase ml-2">${escapeHtml(t.role)}</span>
          <span class="text-xs ml-2">${formatTalentContact(t.contact)}</span>
          ${portfolioHtml}
        </div>
        <div class="flex items-center gap-3">
          <button onclick="openEditTalentModal(${t.id})" class="text-xs font-bold text-blue-300 hover:underline">Edit</button>
          <button onclick="deleteTalent(${t.id})" class="text-xs font-bold text-rose-300 hover:underline">Hapus</button>
        </div>
      </div>
    `;
  }).join("") || `<p class="text-sm text-white/60">Belum ada talent.</p>`;
}

// --- OWNER: KELOLA PROFIL MODERATOR ---
async function renderAdminUsers() {
  const container = document.getElementById("admin-user-list");
  const { data, error } = await sb.from("admin_profiles").select("id, username, role").order("username", { ascending: true });
  if (error || !data) {
    container.innerHTML = `<p class="text-sm text-rose-300">Gagal memuat daftar profil admin.</p>`;
    return;
  }
  cachedUsers = data;
  container.innerHTML = data.map((u, idx) => `
    <div class="flex flex-wrap items-center justify-between gap-2 bg-ssc-navy/70 border border-white/15 rounded-lg px-4 py-3 text-sm">
      <div><strong>${escapeHtml(u.username)}</strong> <span class="text-[10px] font-bold uppercase ml-2 px-2 py-0.5 rounded bg-white text-[#0f1d45]">${escapeHtml(u.role)}</span></div>
      ${u.role !== "Owner"
        ? `<div class="flex items-center gap-3">
             <button onclick="openEditUserModal(${idx})" class="text-xs font-bold text-blue-300 hover:underline">Edit</button>
             <button onclick="deleteUser(${idx})" class="text-xs font-bold text-rose-300 hover:underline">Hapus</button>
           </div>`
        : `<span class="text-xs text-blue-200">Utama</span>`}
    </div>
  `).join("");
}

function openEditUserModal(index) {
  const u = cachedUsers[index];
  if (!u) return;
  document.getElementById("edit-mod-old-user").value = u.id;
  document.getElementById("edit-mod-user").value = u.username;
  document.getElementById("edit-user-modal").classList.remove("hidden");
}

function closeEditUserModal() {
  document.getElementById("edit-user-modal").classList.add("hidden");
}

async function submitEditModerator(e) {
  e.preventDefault();
  const btn = document.getElementById("edit-mod-btn");
  const userId = document.getElementById("edit-mod-old-user").value;
  const newUsername = document.getElementById("edit-mod-user").value.trim();
  btn.disabled = true;
  btn.textContent = "Menyimpan...";
  try {
    const { error } = await sb.from("admin_profiles").update({ username: newUsername }).eq("id", userId);
    if (error) throw new Error(error.message);
    closeEditUserModal();
    renderAdminUsers();
  } catch (err) {
    alert("Gagal update nama moderator: " + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = "Simpan";
  }
}

async function deleteUser(index) {
  const u = cachedUsers[index];
  if (!u || u.role === "Owner") return;
  if (!confirm(`Hapus profil moderator "${u.username}"?`)) return;
  const { error } = await sb.from("admin_profiles").delete().eq("id", u.id);
  if (error) return alert("Gagal menghapus profil: " + error.message);
  renderAdminUsers();
}

// Jalankan routing awal setelah DOM siap
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", () => {
    loadTalentRoles();
    handleRouteFromUrl();
  });
} else {
  loadTalentRoles();
  handleRouteFromUrl();
}