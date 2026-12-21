// === KONFIGURASI SUPABASE ===
const SUPABASE_URL = "https://elryetezemihnwgxxhnw.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_JcWgMRywT0LWdSO8HmYuyA_7duWutwk";

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

let currentUser = JSON.parse(sessionStorage.getItem("ssc_user") || "null");

// --- HELPER: SIMPAN FOTO DARI KAMERA / GALERI ---
let selectedBeforePhoto = null;
let selectedAfterPhoto = null;

function handlePhotoPick(event, type) {
  const file = event.target.files[0];
  if (!file) return;

  if (type === "before") {
    selectedBeforePhoto = file;
    const label = document.getElementById("loan-photo-before-name");
    label.textContent = `Foto terpilih: ${file.name}`;
    label.classList.remove("hidden");
  } else if (type === "after") {
    selectedAfterPhoto = file;
    const label = document.getElementById("return-photo-after-name");
    label.textContent = `Foto terpilih: ${file.name}`;
    label.classList.remove("hidden");
  }
}

// --- HELPER: NORMALISASI URL PORTOFOLIO ---
function normalizeUrl(url) {
  const clean = (url || "").trim();
  if (!clean) return "";
  if (/^https?:\/\//i.test(clean)) return clean;
  return `https://${clean}`;
}

// --- HELPER: DETEKSI LINK INSTAGRAM ("@") ATAU WHATSAPP (ANGKA) ---
function getTalentContactInfo(contact) {
  const clean = (contact || "").trim();

  if (clean.startsWith("@")) {
    const username = clean.slice(1).trim().replace(/\s+/g, "");
    if (username) {
      return {
        label: `@${username}`,
        url: `https://instagram.com/${username}`
      };
    }
  }

  const digits = clean.replace(/[^0-9]/g, "");
  if (digits.length >= 8 && /^[\d+\-\s()]+$/.test(clean)) {
    let waNumber = digits;
    if (waNumber.startsWith("0")) {
      waNumber = "62" + waNumber.slice(1);
    }
    return {
      label: clean,
      url: `https://wa.me/${waNumber}`
    };
  }

  return { label: clean, url: null };
}

function formatTalentContact(contact) {
  const info = getTalentContactInfo(contact);
  if (info.url) {
    return `<a href="${info.url}" target="_blank" rel="noopener noreferrer" class="underline text-blue-300 hover:text-white font-semibold">${info.label}</a>`;
  }
  return `<span class="text-white font-semibold">${info.label}</span>`;
}

// --- HELPER: INISIALISASI KALENDER dd/mm/yyyy (±5 TAHUN) ---
let fpStart = null;
let fpEnd = null;

function initDatePickers() {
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
    defaultDate: today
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
    }
  });
}

function dmyToIso(dmyStr) {
  const parts = dmyStr.split("/");
  if (parts.length !== 3) return "";
  return `${parts[2]}-${parts[1].padStart(2, "0")}-${parts[0].padStart(2, "0")}`;
}

function isoToDmy(isoStr) {
  if (!isoStr) return "-";
  const parts = isoStr.split("-");
  if (parts.length !== 3) return isoStr;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

// --- HELPER: HITUNG SISA HARI / LEWAT HARI ---
function getRemainingDaysInfo(endDateStr) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const endDate = new Date(endDateStr + "T00:00:00");
  const diffDays = Math.round((endDate - today) / (1000 * 60 * 60 * 24));

  if (diffDays > 0) {
    return `<span class="inline-block px-2 py-0.5 rounded bg-blue-500/20 border border-blue-400/30 text-blue-200 font-bold">-${diffDays} day</span>`;
  } else if (diffDays === 0) {
    return `<span class="inline-block px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-amber-300 font-bold">0 day (Hari ini)</span>`;
  } else {
    return `<span class="inline-block px-2 py-0.5 rounded bg-rose-500/20 border border-rose-400/40 text-rose-300 font-bold">+${Math.abs(diffDays)} day (Lewat)</span>`;
  }
}

// --- HELPER: KONVERSI FOTO KE WEBP & UPLOAD KE SUPABASE STORAGE ---
async function convertToWebPAndUpload(file, prefix) {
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

  const webpBlob = await new Promise(resolve =>
    canvas.toBlob(blob => resolve(blob), "image/webp", 0.75)
  );

  const fileName = `${prefix}-${Date.now()}.webp`;
  const { error } = await sb.storage
    .from("foto-alat")
    .upload(fileName, webpBlob, { contentType: "image/webp", upsert: false });

  if (error) throw new Error("Gagal upload foto: " + error.message);

  const { data } = sb.storage.from("foto-alat").getPublicUrl(fileName);
  return data.publicUrl;
}

// --- NAVIGASI & ROUTING HASH (#admin) ---
function switchPage(page) {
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

  // Jaga URL tetap bersih saat keluar dari #admin
  if (page !== "admin" && window.location.hash === "#admin") {
    history.replaceState(null, "", window.location.pathname + window.location.search);
  }

  if (page === "talent") renderTalents();
  if (page === "alat") renderPublicEquipment();
  if (page === "pinjam") {
    initDatePickers();
    renderLoanDropdown();
  }
  if (page === "admin") renderAdminView();
}

function handleRouteFromUrl() {
  const hash = window.location.hash.toLowerCase();
  if (hash === "#admin") {
    switchPage("admin");
  } else {
    switchPage("beranda");
  }
}

window.addEventListener("hashchange", handleRouteFromUrl);

// --- HALAMAN TALENT (KLIK -> LINK PORTOFOLIO) ---
async function renderTalents() {
  const filter = document.getElementById("filter-role").value;
  const list = document.getElementById("talent-list");

  let query = sb.from("talents").select("*").order("id", { ascending: false });
  if (filter !== "Semua") query = query.eq("role", filter);

  const { data, error } = await query;
  if (error) {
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
        <span class="inline-block text-[10px] font-black uppercase tracking-widest px-2.5 py-1 rounded bg-white text-[#0f1d45]">${t.role}</span>
        ${badgeLabel ? `<span class="text-[11px] font-bold text-blue-300">${badgeLabel}</span>` : ""}
      </div>
      <h3 class="text-lg font-extrabold tracking-tight text-white">${t.name}</h3>
      <p class="text-xs text-blue-200">Kontak: <span class="text-white font-semibold">${contactInfo.label}</span></p>
    `;

    if (targetUrl) {
      return `
        <a href="${targetUrl}" target="_blank" rel="noopener noreferrer" class="block bg-ssc-navy/70 border border-white/15 hover:border-white/50 hover:bg-ssc-navy transition rounded-xl p-5 space-y-2 cursor-pointer">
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

// --- HALAMAN STATUS ALAT (PUBLIK) ---
async function renderPublicEquipment() {
  const tbody = document.getElementById("public-alat-list");
  const [{ data: equipment, error }, { data: activeLoans }] = await Promise.all([
    sb.from("equipment").select("*").order("id", { ascending: true }),
    sb.from("loans").select("equipment_id, borrower, end_date").eq("status", "Dipinjam")
  ]);

  if (error || !equipment) {
    tbody.innerHTML = `<tr><td colspan="5" class="px-4 py-4 text-rose-300">Gagal memuat data alat.</td></tr>`;
    return;
  }

  const loanMap = {};
  (activeLoans || []).forEach(l => {
    loanMap[l.equipment_id] = l;
  });

  tbody.innerHTML = equipment.map(item => {
    let badge = "bg-white text-[#0f1d45]";
    if (item.status === "Tidak Tersedia" || item.status === "Dipinjam") {
      badge = "bg-white/10 text-blue-200 border border-white/25";
    } else if (item.status === "Maintenance") {
      badge = "bg-amber-500/20 text-amber-200 border border-amber-400/30";
    }

    const activeLoan = loanMap[item.id];
    let infoHtml = `<span class="text-xs text-blue-200/80">${item.note || "-"}</span>`;
    if (activeLoan && item.status !== "Ready") {
      infoHtml = `
        <div class="space-y-1 text-xs">
          <div>Peminjam: <strong class="text-white font-black text-sm tracking-wide">${activeLoan.borrower}</strong></div>
          <div>Sisa waktu: ${getRemainingDaysInfo(activeLoan.end_date)}</div>
        </div>
      `;
    }

    return `
      <tr>
        <td class="px-4 py-3 font-mono text-xs text-blue-200">${item.code}</td>
        <td class="px-4 py-3 font-bold text-white">${item.name}</td>
        <td class="px-4 py-3 text-blue-100/80">${item.category}</td>
        <td class="px-4 py-3"><span class="text-[11px] font-extrabold uppercase px-2.5 py-0.5 rounded-full ${badge}">${item.status}</span></td>
        <td class="px-4 py-3">${infoHtml}</td>
      </tr>
    `;
  }).join("");
}

// --- HALAMAN FORM PINJAM ---
async function renderLoanDropdown() {
  const select = document.getElementById("loan-item");
  const { data } = await sb.from("equipment").select("*").eq("status", "Ready").order("id", { ascending: true });
  if (!data || data.length === 0) {
    select.innerHTML = `<option value="">Semua alat sedang tidak tersedia</option>`;
    return;
  }
  select.innerHTML = data.map(e => `<option value="${e.id}" data-name="${e.name}">${e.code} — ${e.name}</option>`).join("");
}

async function submitLoanRequest(e) {
  e.preventDefault();
  const btn = document.getElementById("loan-submit-btn");
  const select = document.getElementById("loan-item");
  const equipmentId = Number(select.value);
  const equipmentName = select.options[select.selectedIndex]?.dataset?.name || "";
  const photoFile = selectedBeforePhoto;

  const startRaw = document.getElementById("loan-start").value;
  const endRaw = document.getElementById("loan-end").value;
  const startIso = dmyToIso(startRaw);
  const endIso = dmyToIso(endRaw);

  if (!equipmentId) return alert("Pilih alat yang tersedia.");
  if (!startIso || !endIso) return alert("Pilih tanggal pinjam dan kembali dari kalender.");
  if (new Date(endIso) < new Date(startIso)) {
    return alert("Tanggal kembali tidak boleh lebih awal dari tanggal pinjam!");
  }
  if (!photoFile) return alert("Wajib mengambil atau memilih foto kondisi alat sebelum dipinjam.");

  btn.disabled = true;
  btn.textContent = "Mengompres WebP & Mengirim...";

  try {
    const photoBeforeUrl = await convertToWebPAndUpload(photoFile, "sebelum");

    const { error } = await sb.from("loans").insert([{
      borrower: document.getElementById("loan-name").value,
      phone: document.getElementById("loan-phone").value,
      equipment_id: equipmentId,
      equipment_name: equipmentName,
      start_date: startIso,
      end_date: endIso,
      note: document.getElementById("loan-note").value,
      photo_before_url: photoBeforeUrl,
      status: "Menunggu"
    }]);

    if (error) throw new Error(error.message);

    e.target.reset();
    selectedBeforePhoto = null;
    document.getElementById("loan-photo-camera").value = "";
    document.getElementById("loan-photo-gallery").value = "";
    document.getElementById("loan-photo-before-name").classList.add("hidden");

    if (fpStart && fpEnd) {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      fpStart.setDate(today, true);
      fpEnd.set("minDate", today);
      fpEnd.setDate(today, true);
    }

    const fb = document.getElementById("loan-feedback");
    fb.textContent = "Pengajuan & foto WebP berhasil dikirim! Menunggu persetujuan Admin/Moderator.";
    fb.classList.remove("hidden");
    setTimeout(() => fb.classList.add("hidden"), 5000);
  } catch (err) {
    alert("Gagal mengirim pengajuan: " + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = "Kirim Pengajuan Pinjam";
  }
}

// --- LOGIN / LOGOUT ---
async function handleLogin(e) {
  e.preventDefault();
  const username = document.getElementById("login-user").value.trim();
  const password = document.getElementById("login-pass").value;

  const { data, error } = await sb.from("users")
    .select("username, role")
    .eq("username", username)
    .eq("password", password)
    .maybeSingle();

  const err = document.getElementById("login-error");
  if (error) {
    err.textContent = "Error koneksi Supabase: " + error.message;
    err.classList.remove("hidden");
    return;
  }
  if (!data) {
    err.textContent = "Username atau password salah.";
    err.classList.remove("hidden");
    return;
  }

  err.classList.add("hidden");
  currentUser = data;
  sessionStorage.setItem("ssc_user", JSON.stringify(currentUser));
  renderAdminView();
}

function handleLogout() {
  currentUser = null;
  sessionStorage.removeItem("ssc_user");
  renderAdminView();
}

function renderAdminView() {
  const loginBox = document.getElementById("admin-login-box");
  const dash = document.getElementById("admin-dashboard");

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
  if (currentUser.role === "Owner") userTabBtn.classList.remove("hidden");
  else userTabBtn.classList.add("hidden");

  renderAdminLogs();
  renderAdminEquipment();
  renderAdminTalents();
  renderAdminUsers();
}

function switchAdminTab(tab) {
  document.querySelectorAll(".admin-tab-panel").forEach(p => p.classList.add("hidden"));
  document.getElementById(`admin-tab-${tab}`).classList.remove("hidden");

  document.querySelectorAll(".admin-tab-btn").forEach(b => {
    b.classList.remove("bg-white", "text-[#0f1d45]");
    b.classList.add("bg-ssc-navy", "text-white", "border", "border-white/20");
  });
  const active = document.querySelector(`[data-tab="${tab}"]`);
  active.classList.remove("bg-ssc-navy", "text-white", "border", "border-white/20");
  active.classList.add("bg-white", "text-[#0f1d45]");
}

// --- ADMIN: LOG KELUAR-MASUK ---
async function renderAdminLogs() {
  const tbody = document.getElementById("admin-log-list");
  const { data } = await sb.from("loans").select("*").order("id", { ascending: false });
  if (!data) return;

  tbody.innerHTML = data.map(l => {
    const safeBorrower = (l.borrower || "").replace(/'/g, "");
    const safeName = (l.equipment_name || "").replace(/'/g, "");

    let photoLinks = [];
    if (l.photo_before_url) {
      photoLinks.push(`<a href="${l.photo_before_url}" target="_blank" class="underline text-blue-300 hover:text-white">Foto Sebelum</a>`);
    }
    if (l.photo_after_url) {
      photoLinks.push(`<a href="${l.photo_after_url}" target="_blank" class="underline text-emerald-300 hover:text-white">Foto Sesudah</a>`);
    }

    let checkInfo = "";
    if (l.status === "Kembali") {
      const condBadge = l.return_condition === "Aman" ? "text-emerald-300" : "text-amber-300";
      checkInfo = `
        <div class="text-[11px] mt-1 space-y-0.5">
          <div class="${condBadge} font-bold">Kondisi: ${l.return_condition || "-"}</div>
          <div class="text-blue-200">Diterima oleh: <strong class="text-white">${l.received_by || "-"}</strong></div>
          ${l.return_note ? `<div class="text-white/70">${l.return_note}</div>` : ""}
        </div>
      `;
    } else if (l.status === "Dipinjam") {
      checkInfo = `<div class="text-[11px] mt-1">${getRemainingDaysInfo(l.end_date)}</div>`;
    }

    let actions = `<span class="text-xs text-white/50">Selesai</span>`;
    if (l.status === "Menunggu") {
      actions = `
        <div class="flex flex-wrap gap-1">
          <button onclick="updateLoanStatus(${l.id}, ${l.equipment_id}, 'Dipinjam', '${safeBorrower}', '${l.end_date}')" class="text-xs font-bold px-2.5 py-1 rounded bg-white text-[#0f1d45]">Setujui</button>
          <button onclick="updateLoanStatus(${l.id}, ${l.equipment_id}, 'Ditolak', '${safeBorrower}', '${l.end_date}')" class="text-xs font-bold px-2.5 py-1 rounded border border-white/30 text-white">Tolak</button>
        </div>
      `;
    } else if (l.status === "Dipinjam") {
      actions = `
        <div class="flex flex-wrap gap-1">
          <button onclick="openReturnModal(${l.id}, ${l.equipment_id}, '${safeName}')" class="text-xs font-bold px-2.5 py-1 rounded bg-blue-500 text-white">Tandai Kembali</button>
          <button onclick="cancelApprovedLoan(${l.id}, ${l.equipment_id})" class="text-xs font-bold px-2.5 py-1 rounded bg-rose-500/20 border border-rose-400/40 text-rose-200 hover:bg-rose-500 hover:text-white">Batalkan</button>
        </div>
      `;
    } else if (l.status === "Ditolak") {
      actions = `
        <button onclick="updateLoanStatus(${l.id}, ${l.equipment_id}, 'Menunggu', '${safeBorrower}', '${l.end_date}')" class="text-xs font-bold px-2.5 py-1 rounded border border-white/30 text-blue-200 hover:bg-white hover:text-[#0f1d45]">Buka Kembali</button>
      `;
    }

    return `
      <tr>
        <td class="px-4 py-3 align-top">
          <div class="font-black text-white">${l.borrower}</div>
          <div class="text-xs text-blue-200">${l.phone} • ${l.note}</div>
        </td>
        <td class="px-4 py-3 align-top">
          <div class="font-semibold">${l.equipment_name}</div>
          <div class="text-[11px] flex gap-3 mt-1">${photoLinks.join(" • ") || "<span class='text-white/40'>Tanpa foto</span>"}</div>
        </td>
        <td class="px-4 py-3 align-top text-xs text-blue-200 whitespace-nowrap">${isoToDmy(l.start_date)}<br/>s/d ${isoToDmy(l.end_date)}</td>
        <td class="px-4 py-3 align-top">
          <span class="text-xs font-extrabold uppercase">${l.status}</span>
          ${checkInfo}
        </td>
        <td class="px-4 py-3 align-top">${actions}</td>
      </tr>
    `;
  }).join("");
}

async function updateLoanStatus(loanId, equipmentId, newStatus, borrower, endDate) {
  await sb.from("loans").update({ status: newStatus }).eq("id", loanId);

  if (equipmentId && newStatus === "Dipinjam") {
    await sb.from("equipment").update({
      status: "Tidak Tersedia",
      note: `Dipinjam oleh ${borrower}`
    }).eq("id", equipmentId);
  }
  renderAdminLogs();
  renderAdminEquipment();
}

async function cancelApprovedLoan(loanId, equipmentId) {
  const yakin = confirm("Batalkan persetujuan ini? Status pengajuan akan kembali ke 'Menunggu' dan alat kembali 'Ready'.");
  if (!yakin) return;

  await sb.from("loans").update({ status: "Menunggu" }).eq("id", loanId);
  if (equipmentId) {
    await sb.from("equipment").update({
      status: "Ready",
      note: `Persetujuan dibatalkan oleh ${currentUser.username}`
    }).eq("id", equipmentId);
  }
  renderAdminLogs();
  renderAdminEquipment();
}

// --- MODAL VERIFIKASI PENGEMBALIAN ---
function openReturnModal(loanId, equipmentId, equipmentName) {
  document.getElementById("return-loan-id").value = loanId;
  document.getElementById("return-equipment-id").value = equipmentId;
  document.getElementById("return-modal-title").textContent = `Terima: ${equipmentName}`;
  document.getElementById("return-receiver-name").textContent = `${currentUser.username} (${currentUser.role})`;
  document.getElementById("return-condition").value = "Aman";
  document.getElementById("return-note").value = "";
  selectedAfterPhoto = null;
  document.getElementById("return-photo-camera").value = "";
  document.getElementById("return-photo-gallery").value = "";
  document.getElementById("return-photo-after-name").classList.add("hidden");
  document.getElementById("return-modal").classList.remove("hidden");
}

function closeReturnModal() {
  document.getElementById("return-modal").classList.add("hidden");
}

async function submitReturnVerification(e) {
  e.preventDefault();
  const btn = document.getElementById("return-submit-btn");
  const loanId = Number(document.getElementById("return-loan-id").value);
  const equipmentId = Number(document.getElementById("return-equipment-id").value);
  const condition = document.getElementById("return-condition").value;
  const note = document.getElementById("return-note").value.trim();
  const photoFile = selectedAfterPhoto;

  if (!photoFile) return alert("Wajib mengambil atau memilih foto kondisi sesudah kembali.");

  btn.disabled = true;
  btn.textContent = "Menyimpan...";

  try {
    const photoAfterUrl = await convertToWebPAndUpload(photoFile, "sesudah");

    await sb.from("loans").update({
      status: "Kembali",
      return_condition: condition,
      return_note: note,
      received_by: currentUser.username,
      photo_after_url: photoAfterUrl,
      returned_at: new Date().toISOString()
    }).eq("id", loanId);

    if (equipmentId) {
      const nextEquipStatus = condition === "Aman" ? "Ready" : "Maintenance";
      const nextNote = condition === "Aman"
        ? `Kembali Aman — diterima ${currentUser.username}`
        : `Perlu cek (${condition}) — diterima ${currentUser.username}`;
      await sb.from("equipment").update({ status: nextEquipStatus, note: nextNote }).eq("id", equipmentId);
    }

    closeReturnModal();
    renderAdminLogs();
    renderAdminEquipment();
  } catch (err) {
    alert("Gagal menyimpan verifikasi: " + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = "Simpan & Terima";
  }
}

// --- ADMIN: KELOLA ALAT (STATUS, EDIT, HAPUS) ---
let cachedEquipment = [];

async function addEquipment(e) {
  e.preventDefault();
  const { error } = await sb.from("equipment").insert([{
    code: document.getElementById("new-alat-code").value.trim(),
    name: document.getElementById("new-alat-name").value.trim(),
    category: document.getElementById("new-alat-cat").value.trim(),
    status: "Ready",
    note: "Ditambahkan oleh " + currentUser.username
  }]);
  if (error) return alert(error.message);
  e.target.reset();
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
  document.getElementById("edit-alat-cat").value = item.category || "";
  document.getElementById("edit-alat-status").value = item.status || "Ready";
  document.getElementById("edit-alat-note").value = item.note || "";
  document.getElementById("edit-alat-modal").classList.remove("hidden");
}

function closeEditEquipmentModal() {
  document.getElementById("edit-alat-modal").classList.add("hidden");
}

async function submitEditEquipment(e) {
  e.preventDefault();
  const btn = document.getElementById("edit-alat-btn");
  const id = Number(document.getElementById("edit-alat-id").value);

  btn.disabled = true;
  btn.textContent = "Menyimpan...";

  const { error } = await sb.from("equipment").update({
    code: document.getElementById("edit-alat-code").value.trim(),
    name: document.getElementById("edit-alat-name").value.trim(),
    category: document.getElementById("edit-alat-cat").value.trim(),
    status: document.getElementById("edit-alat-status").value,
    note: document.getElementById("edit-alat-note").value.trim()
  }).eq("id", id);

  btn.disabled = false;
  btn.textContent = "Simpan";

  if (error) return alert("Gagal update alat: " + error.message);
  closeEditEquipmentModal();
  renderAdminEquipment();
}

async function deleteEquipment(id, name) {
  if (!confirm(`Hapus alat "${name}" dari inventaris?`)) return;
  const { error } = await sb.from("equipment").delete().eq("id", id);
  if (error) return alert("Gagal menghapus alat: " + error.message);
  renderAdminEquipment();
}

async function renderAdminEquipment() {
  const tbody = document.getElementById("admin-alat-list");
  const { data } = await sb.from("equipment").select("*").order("id", { ascending: true });
  if (!data) return;

  cachedEquipment = data;
  tbody.innerHTML = data.map(e => {
    const safeName = (e.name || "").replace(/'/g, "");
    const statusBadge = e.status === "Ready"
      ? "bg-white text-[#0f1d45]"
      : (e.status === "Maintenance"
          ? "bg-amber-500/20 text-amber-200 border border-amber-400/30"
          : "bg-white/10 text-blue-200 border border-white/25");

    return `
      <tr>
        <td class="px-4 py-3 font-mono text-xs text-blue-200">${e.code}</td>
        <td class="px-4 py-3 font-semibold text-white">
          <div>${e.name}</div>
          ${e.note ? `<div class="text-[11px] font-normal text-blue-200/70">${e.note}</div>` : ""}
        </td>
        <td class="px-4 py-3 text-xs text-blue-100/80">${e.category}</td>
        <td class="px-4 py-3">
          <span class="text-[11px] font-extrabold uppercase px-2.5 py-0.5 rounded-full ${statusBadge}">${e.status}</span>
        </td>
        <td class="px-4 py-3">
          <div class="flex flex-wrap items-center gap-2">
            <button onclick="setEquipmentStatus(${e.id}, 'Ready')" class="text-xs font-bold px-2.5 py-1 rounded ${e.status === 'Ready' ? 'bg-white text-[#0f1d45]' : 'border border-white/30 text-white hover:bg-white hover:text-[#0f1d45]'} transition">Ready</button>
            <button onclick="setEquipmentStatus(${e.id}, 'Maintenance')" class="text-xs font-bold px-2.5 py-1 rounded ${e.status === 'Maintenance' ? 'bg-amber-500 text-black' : 'border border-amber-400/40 text-amber-200 hover:bg-amber-500 hover:text-black'} transition">Maint.</button>
            <button onclick="openEditEquipmentModal(${e.id})" class="text-xs font-bold text-blue-300 hover:underline ml-1">Edit</button>
            <button onclick="deleteEquipment(${e.id}, '${safeName}')" class="text-xs font-bold text-rose-300 hover:underline">Hapus</button>
          </div>
        </td>
      </tr>
    `;
  }).join("");
}

// --- ADMIN: KELOLA TALENT ---
let cachedTalents = [];

async function addTalent(e) {
  e.preventDefault();
  const { error } = await sb.from("talents").insert([{
    name: document.getElementById("new-talent-name").value.trim(),
    role: document.getElementById("new-talent-role").value,
    contact: document.getElementById("new-talent-contact").value.trim(),
    portfolio_url: normalizeUrl(document.getElementById("new-talent-portfolio").value)
  }]);
  if (error) return alert(error.message);
  e.target.reset();
  renderAdminTalents();
}

function openEditTalentModal(id) {
  const t = cachedTalents.find(item => item.id === id);
  if (!t) return;

  document.getElementById("edit-talent-id").value = t.id;
  document.getElementById("edit-talent-name").value = t.name;
  document.getElementById("edit-talent-role").value = t.role;
  document.getElementById("edit-talent-contact").value = t.contact;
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

  const { error } = await sb.from("talents").update({
    name: document.getElementById("edit-talent-name").value.trim(),
    role: document.getElementById("edit-talent-role").value,
    contact: document.getElementById("edit-talent-contact").value.trim(),
    portfolio_url: normalizeUrl(document.getElementById("edit-talent-portfolio").value)
  }).eq("id", id);

  btn.disabled = false;
  btn.textContent = "Simpan";

  if (error) return alert("Gagal update talent: " + error.message);
  closeEditTalentModal();
  renderAdminTalents();
}

async function deleteTalent(id) {
  if (!confirm("Hapus talent ini?")) return;
  await sb.from("talents").delete().eq("id", id);
  renderAdminTalents();
}

async function renderAdminTalents() {
  const container = document.getElementById("admin-talent-list");
  const { data } = await sb.from("talents").select("*").order("id", { ascending: false });
  if (!data) return;

  cachedTalents = data;
  container.innerHTML = data.map(t => {
    const pUrl = normalizeUrl(t.portfolio_url);
    const portfolioHtml = pUrl
      ? `<a href="${pUrl}" target="_blank" rel="noopener noreferrer" class="text-xs font-semibold text-emerald-300 underline hover:text-white ml-2">Portofolio ↗</a>`
      : `<span class="text-[11px] text-white/40 ml-2">(Belum ada link portofolio)</span>`;

    return `
      <div class="flex flex-wrap items-center justify-between gap-2 bg-ssc-navy/70 border border-white/15 rounded-lg px-4 py-3 text-sm">
        <div>
          <strong>${t.name}</strong>
          <span class="text-blue-200 text-xs font-bold uppercase ml-2">${t.role}</span>
          <span class="text-xs ml-2">${formatTalentContact(t.contact)}</span>
          ${portfolioHtml}
        </div>
        <div class="flex items-center gap-3">
          <button onclick="openEditTalentModal(${t.id})" class="text-xs font-bold text-blue-300 hover:underline">Edit</button>
          <button onclick="deleteTalent(${t.id})" class="text-xs font-bold text-rose-300 hover:underline">Hapus</button>
        </div>
      </div>
    `;
  }).join("");
}

// --- OWNER: KELOLA MODERATOR ---
async function addModerator(e) {
  e.preventDefault();
  const { error } = await sb.from("users").insert([{
    username: document.getElementById("new-mod-user").value.trim(),
    password: document.getElementById("new-mod-pass").value,
    role: "Moderator"
  }]);
  if (error) return alert("Gagal: username mungkin sudah dipakai.");
  e.target.reset();
  renderAdminUsers();
}

function openEditUserModal(username) {
  document.getElementById("edit-mod-old-user").value = username;
  document.getElementById("edit-mod-user").value = username;
  document.getElementById("edit-mod-pass").value = "";
  document.getElementById("edit-user-modal").classList.remove("hidden");
}

function closeEditUserModal() {
  document.getElementById("edit-user-modal").classList.add("hidden");
}

async function submitEditModerator(e) {
  e.preventDefault();
  const btn = document.getElementById("edit-mod-btn");
  const oldUsername = document.getElementById("edit-mod-old-user").value;
  const newUsername = document.getElementById("edit-mod-user").value.trim();
  const newPassword = document.getElementById("edit-mod-pass").value;

  const payload = { username: newUsername };
  if (newPassword) payload.password = newPassword;

  btn.disabled = true;
  btn.textContent = "Menyimpan...";

  const { error } = await sb.from("users").update(payload).eq("username", oldUsername);

  btn.disabled = false;
  btn.textContent = "Simpan";

  if (error) return alert("Gagal update moderator: username mungkin sudah dipakai.");
  closeEditUserModal();
  renderAdminUsers();
}

async function deleteUser(username) {
  if (username === "owner") return;
  if (!confirm(`Hapus akun moderator "${username}"?`)) return;
  await sb.from("users").delete().eq("username", username);
  renderAdminUsers();
}

async function renderAdminUsers() {
  const container = document.getElementById("admin-user-list");
  const { data } = await sb.from("users").select("username, role").order("id", { ascending: true });
  if (!data) return;

  container.innerHTML = data.map(u => `
    <div class="flex flex-wrap items-center justify-between gap-2 bg-ssc-navy/70 border border-white/15 rounded-lg px-4 py-3 text-sm">
      <div><strong>${u.username}</strong> <span class="text-[10px] font-bold uppercase ml-2 px-2 py-0.5 rounded bg-white text-[#0f1d45]">${u.role}</span></div>
      ${u.role !== "Owner"
        ? `<div class="flex items-center gap-3">
             <button onclick="openEditUserModal('${u.username}')" class="text-xs font-bold text-blue-300 hover:underline">Edit</button>
             <button onclick="deleteUser('${u.username}')" class="text-xs font-bold text-rose-300 hover:underline">Hapus</button>
           </div>`
        : `<span class="text-xs text-blue-200">Utama</span>`}
    </div>
  `).join("");
}

// Load awal sesuai URL
handleRouteFromUrl();
