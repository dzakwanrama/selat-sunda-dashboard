// --- DATA AWAL (disimpan di localStorage agar tidak hilang saat refresh) ---
const defaultData = {
  users: [
    { username: "owner", password: "selatsunda123", role: "Owner" },
    { username: "mod1", password: "mod123", role: "Moderator" }
  ],
  talents: [
    { id: 1, name: "Raka Pratama", role: "Director", contact: "@rakapratama" },
    { id: 2, name: "Nadia Putri", role: "Produser", contact: "0812-3456-7890" },
    { id: 3, name: "Dimas Arya", role: "Editor", contact: "@dimasarya.edit" }
  ],
  equipment: [
    { id: 1, code: "CAM-01", name: "Sony FX3 Cinema Line", category: "Kamera", status: "Ready", note: "Lengkap baterai x2" },
    { id: 2, code: "LENS-01", name: "Sigma 24-70mm f/2.8 FE", category: "Lensa", status: "Ready", note: "Kondisi mulus" },
    { id: 3, code: "AUD-01", name: "Rode Wireless GO II", category: "Audio", status: "Tidak Tersedia", note: "Sedang dipinjam proyek luar" }
  ],
  loans: [
    {
      id: 1,
      borrower: "Tim Dokumenter Jogja",
      phone: "0857-0000-1111",
      equipmentId: 3,
      equipmentName: "Rode Wireless GO II",
      startDate: "2026-12-18",
      endDate: "2026-12-21",
      note: "Liputan seni",
      status: "Dipinjam"
    }
  ]
};

function loadDB() {
  const saved = localStorage.getItem("ssc_dashboard_db");
  if (!saved) {
    localStorage.setItem("ssc_dashboard_db", JSON.stringify(defaultData));
    return structuredClone(defaultData);
  }
  return JSON.parse(saved);
}

function saveDB() {
  localStorage.setItem("ssc_dashboard_db", JSON.stringify(db));
}

let db = loadDB();
let currentUser = JSON.parse(sessionStorage.getItem("ssc_user") || "null");

// --- NAVIGASI HALAMAN ---
function switchPage(page) {
  document.querySelectorAll(".page-section").forEach(el => el.classList.add("hidden"));
  document.getElementById(`page-${page}`).classList.remove("hidden");

  document.querySelectorAll(".nav-btn").forEach(btn => {
    btn.classList.remove("bg-amber-500", "text-slate-950", "font-semibold");
    btn.classList.add("bg-slate-800");
  });
  const activeBtn = document.getElementById(`nav-${page}`);
  activeBtn.classList.remove("bg-slate-800");
  activeBtn.classList.add("bg-amber-500", "text-slate-950", "font-semibold");

  if (page === "talent") renderTalents();
  if (page === "alat") renderPublicEquipment();
  if (page === "pinjam") renderLoanDropdown();
  if (page === "admin") renderAdminView();
}

// --- HALAMAN TALENT ---
function renderTalents() {
  const filter = document.getElementById("filter-role").value;
  const list = document.getElementById("talent-list");
  const filtered = filter === "Semua" ? db.talents : db.talents.filter(t => t.role === filter);

  list.innerHTML = filtered.map(t => `
    <div class="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-2">
      <span class="inline-block text-xs px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30">${t.role}</span>
      <h3 class="text-lg font-bold">${t.name}</h3>
      <p class="text-xs text-slate-400">Kontak: <span class="text-slate-200">${t.contact}</span></p>
    </div>
  `).join("") || `<p class="text-sm text-slate-400">Belum ada talent untuk role ini.</p>`;
}

// --- HALAMAN STATUS ALAT (PUBLIK) ---
function renderPublicEquipment() {
  const tbody = document.getElementById("public-alat-list");
  tbody.innerHTML = db.equipment.map(item => {
    const badge = item.status === "Ready"
      ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/30"
      : "bg-rose-500/20 text-rose-300 border-rose-500/30";
    return `
      <tr>
        <td class="px-4 py-3 font-mono text-xs text-slate-400">${item.code}</td>
        <td class="px-4 py-3 font-medium">${item.name}</td>
        <td class="px-4 py-3 text-slate-400">${item.category}</td>
        <td class="px-4 py-3"><span class="text-xs px-2.5 py-0.5 rounded-full border ${badge}">${item.status}</span></td>
        <td class="px-4 py-3 text-xs text-slate-400">${item.note || "-"}</td>
      </tr>
    `;
  }).join("");
}

// --- HALAMAN FORM PINJAM ALAT ---
function renderLoanDropdown() {
  const select = document.getElementById("loan-item");
  const readyItems = db.equipment.filter(e => e.status === "Ready");
  if (readyItems.length === 0) {
    select.innerHTML = `<option value="">Semua alat sedang tidak tersedia</option>`;
    return;
  }
  select.innerHTML = readyItems.map(e => `<option value="${e.id}">${e.code} — ${e.name}</option>`).join("");
}

function submitLoanRequest(e) {
  e.preventDefault();
  const equipmentId = Number(document.getElementById("loan-item").value);
  const equip = db.equipment.find(item => item.id === equipmentId);
  if (!equip) return alert("Pilih alat yang tersedia.");

  db.loans.unshift({
    id: Date.now(),
    borrower: document.getElementById("loan-name").value,
    phone: document.getElementById("loan-phone").value,
    equipmentId: equip.id,
    equipmentName: equip.name,
    startDate: document.getElementById("loan-start").value,
    endDate: document.getElementById("loan-end").value,
    note: document.getElementById("loan-note").value,
    status: "Menunggu"
  });
  saveDB();

  e.target.reset();
  const fb = document.getElementById("loan-feedback");
  fb.textContent = "Pengajuan peminjaman berhasil dikirim! Menunggu persetujuan Admin/Moderator.";
  fb.classList.remove("hidden");
  setTimeout(() => fb.classList.add("hidden"), 4000);
}

// --- LOGIN / LOGOUT ADMIN ---
function handleLogin(e) {
  e.preventDefault();
  const username = document.getElementById("login-user").value.trim();
  const password = document.getElementById("login-pass").value;
  const user = db.users.find(u => u.username === username && u.password === password);

  const err = document.getElementById("login-error");
  if (!user) {
    err.textContent = "Username atau password salah.";
    err.classList.remove("hidden");
    return;
  }
  err.classList.add("hidden");
  currentUser = { username: user.username, role: user.role };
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
    b.classList.remove("bg-amber-500", "text-slate-950", "font-semibold");
    b.classList.add("bg-slate-800");
  });
  const active = document.querySelector(`[data-tab="${tab}"]`);
  active.classList.remove("bg-slate-800");
  active.classList.add("bg-amber-500", "text-slate-950", "font-semibold");
}

// --- ADMIN: LOG KELUAR-MASUK ---
function renderAdminLogs() {
  const tbody = document.getElementById("admin-log-list");
  tbody.innerHTML = db.loans.map(l => {
    let actions = "";
    if (l.status === "Menunggu") {
      actions = `
        <button onclick="updateLoanStatus(${l.id}, 'Dipinjam')" class="text-xs px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-500 mr-1">Setujui</button>
        <button onclick="updateLoanStatus(${l.id}, 'Ditolak')" class="text-xs px-2 py-1 rounded bg-rose-600 hover:bg-rose-500">Tolak</button>
      `;
    } else if (l.status === "Dipinjam") {
      actions = `<button onclick="updateLoanStatus(${l.id}, 'Kembali')" class="text-xs px-2 py-1 rounded bg-sky-600 hover:bg-sky-500">Tandai Kembali</button>`;
    } else {
      actions = `<span class="text-xs text-slate-500">Selesai</span>`;
    }

    return `
      <tr>
        <td class="px-4 py-3">
          <div class="font-medium">${l.borrower}</div>
          <div class="text-xs text-slate-400">${l.phone} • ${l.note}</div>
        </td>
        <td class="px-4 py-3">${l.equipmentName}</td>
        <td class="px-4 py-3 text-xs text-slate-400">${l.startDate} s/d ${l.endDate}</td>
        <td class="px-4 py-3 text-xs font-semibold">${l.status}</td>
        <td class="px-4 py-3">${actions}</td>
      </tr>
    `;
  }).join("");
}

function updateLoanStatus(loanId, newStatus) {
  const loan = db.loans.find(l => l.id === loanId);
  if (!loan) return;
  loan.status = newStatus;

  const equip = db.equipment.find(e => e.id === loan.equipmentId);
  if (equip) {
    if (newStatus === "Dipinjam") {
      equip.status = "Tidak Tersedia";
      equip.note = `Dipinjam oleh ${loan.borrower} (kembali ${loan.endDate})`;
    } else if (newStatus === "Kembali") {
      equip.status = "Ready";
      equip.note = `Dikembalikan pada ${new Date().toLocaleDateString("id-ID")}`;
    }
  }
  saveDB();
  renderAdminLogs();
  renderAdminEquipment();
}

// --- ADMIN: KELOLA ALAT ---
function addEquipment(e) {
  e.preventDefault();
  db.equipment.push({
    id: Date.now(),
    code: document.getElementById("new-alat-code").value,
    name: document.getElementById("new-alat-name").value,
    category: document.getElementById("new-alat-cat").value,
    status: "Ready",
    note: "Ditambahkan oleh " + currentUser.username
  });
  saveDB();
  e.target.reset();
  renderAdminEquipment();
}

function toggleEquipmentStatus(id) {
  const item = db.equipment.find(e => e.id === id);
  if (!item) return;
  item.status = item.status === "Ready" ? "Tidak Tersedia" : "Ready";
  saveDB();
  renderAdminEquipment();
}

function renderAdminEquipment() {
  const tbody = document.getElementById("admin-alat-list");
  tbody.innerHTML = db.equipment.map(e => `
    <tr>
      <td class="px-4 py-3 font-mono text-xs text-slate-400">${e.code}</td>
      <td class="px-4 py-3">${e.name}</td>
      <td class="px-4 py-3 text-xs">${e.status}</td>
      <td class="px-4 py-3">
        <button onclick="toggleEquipmentStatus(${e.id})" class="text-xs px-2.5 py-1 rounded bg-slate-700 hover:bg-slate-600">Ubah Status</button>
      </td>
    </tr>
  `).join("");
}

// --- ADMIN: KELOLA TALENT ---
function addTalent(e) {
  e.preventDefault();
  db.talents.push({
    id: Date.now(),
    name: document.getElementById("new-talent-name").value,
    role: document.getElementById("new-talent-role").value,
    contact: document.getElementById("new-talent-contact").value
  });
  saveDB();
  e.target.reset();
  renderAdminTalents();
}

function deleteTalent(id) {
  db.talents = db.talents.filter(t => t.id !== id);
  saveDB();
  renderAdminTalents();
}

function renderAdminTalents() {
  const container = document.getElementById("admin-talent-list");
  container.innerHTML = db.talents.map(t => `
    <div class="flex items-center justify-between bg-slate-900 border border-slate-800 rounded-lg px-4 py-2.5 text-sm">
      <div><strong>${t.name}</strong> <span class="text-amber-300 text-xs ml-2">${t.role}</span> <span class="text-slate-400 text-xs ml-2">${t.contact}</span></div>
      <button onclick="deleteTalent(${t.id})" class="text-xs text-rose-400 hover:underline">Hapus</button>
    </div>
  `).join("");
}

// --- OWNER: KELOLA MODERATOR ---
function addModerator(e) {
  e.preventDefault();
  const username = document.getElementById("new-mod-user").value.trim();
  const password = document.getElementById("new-mod-pass").value;
  if (db.users.some(u => u.username === username)) return alert("Username sudah dipakai!");

  db.users.push({ username, password, role: "Moderator" });
  saveDB();
  e.target.reset();
  renderAdminUsers();
}

function deleteUser(username) {
  if (username === "owner") return;
  db.users = db.users.filter(u => u.username !== username);
  saveDB();
  renderAdminUsers();
}

function renderAdminUsers() {
  const container = document.getElementById("admin-user-list");
  container.innerHTML = db.users.map(u => `
    <div class="flex items-center justify-between bg-slate-900 border border-slate-800 rounded-lg px-4 py-2.5 text-sm">
      <div><strong>${u.username}</strong> <span class="text-xs ml-2 px-2 py-0.5 rounded bg-slate-800 text-amber-300">${u.role}</span></div>
      ${u.role !== "Owner" ? `<button onclick="deleteUser('${u.username}')" class="text-xs text-rose-400 hover:underline">Hapus</button>` : `<span class="text-xs text-slate-500">Utama</span>`}
    </div>
  `).join("");
}

// Render awal
renderTalents();