// === KONFIGURASI SUPABASE ===
const SUPABASE_URL = "https:///elryetezemihnwgxxhnw.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_JcWgMRywT0LWdSO8HmYuyA_7duWutwk";

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

let currentUser = JSON.parse(sessionStorage.getItem("ssc_user") || "null");

// --- NAVIGASI ---
function switchPage(page) {
  document.querySelectorAll(".page-section").forEach(el => el.classList.add("hidden"));
  document.getElementById(`page-${page}`).classList.remove("hidden");

  document.querySelectorAll(".nav-btn").forEach(btn => {
    btn.classList.remove("bg-white", "text-ssc-navy");
    btn.classList.add("bg-white/10", "text-white");
  });
  const activeBtn = document.getElementById(`nav-${page}`);
  activeBtn.classList.remove("bg-white/10", "text-white");
  activeBtn.classList.add("bg-white", "text-ssc-navy");

  if (page === "talent") renderTalents();
  if (page === "alat") renderPublicEquipment();
  if (page === "pinjam") renderLoanDropdown();
  if (page === "admin") renderAdminView();
}

// --- HALAMAN TALENT ---
async function renderTalents() {
  const filter = document.getElementById("filter-role").value;
  const list = document.getElementById("talent-list");

  let query = sb.from("talents").select("*").order("id", { ascending: false });
  if (filter !== "Semua") query = query.eq("role", filter);

  const { data, error } = await query;
  if (error) {
    list.innerHTML = `<p class="text-sm text-rose-300">Gagal memuat data talent. Pastikan SUPABASE_ANON_KEY sudah benar.</p>`;
    return;
  }

  list.innerHTML = data.map(t => `
    <div class="bg-ssc-navy/70 border border-white/15 hover:border-white/40 transition rounded-xl p-5 space-y-2">
      <span class="inline-block text-[10px] font-black uppercase tracking-widest px-2.5 py-1 rounded bg-white text-ssc-navy">${t.role}</span>
      <h3 class="text-lg font-extrabold tracking-tight text-white">${t.name}</h3>
      <p class="text-xs text-blue-200">Kontak: <span class="text-white font-semibold">${t.contact}</span></p>
    </div>
  `).join("") || `<p class="text-sm text-white/60">Belum ada talent untuk role ini.</p>`;
}

// --- HALAMAN STATUS ALAT (PUBLIK) ---
async function renderPublicEquipment() {
  const tbody = document.getElementById("public-alat-list");
  const { data, error } = await sb.from("equipment").select("*").order("id", { ascending: true });
  if (error) {
    tbody.innerHTML = `<tr><td colspan="5" class="px-4 py-4 text-rose-300">Gagal memuat data alat.</td></tr>`;
    return;
  }

  tbody.innerHTML = data.map(item => {
    const badge = item.status === "Ready"
      ? "bg-white text-ssc-navy"
      : "bg-white/10 text-blue-200 border border-white/25";
    return `
      <tr>
        <td class="px-4 py-3 font-mono text-xs text-blue-200">${item.code}</td>
        <td class="px-4 py-3 font-bold text-white">${item.name}</td>
        <td class="px-4 py-3 text-blue-100/80">${item.category}</td>
        <td class="px-4 py-3"><span class="text-[11px] font-extrabold uppercase px-2.5 py-0.5 rounded-full ${badge}">${item.status}</span></td>
        <td class="px-4 py-3 text-xs text-blue-200/80">${item.note || "-"}</td>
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
  const select = document.getElementById("loan-item");
  const equipmentId = Number(select.value);
  const equipmentName = select.options[select.selectedIndex]?.dataset?.name || "";
  if (!equipmentId) return alert("Pilih alat yang tersedia.");

  const { error } = await sb.from("loans").insert([{
    borrower: document.getElementById("loan-name").value,
    phone: document.getElementById("loan-phone").value,
    equipment_id: equipmentId,
    equipment_name: equipmentName,
    start_date: document.getElementById("loan-start").value,
    end_date: document.getElementById("loan-end").value,
    note: document.getElementById("loan-note").value,
    status: "Menunggu"
  }]);

  if (error) return alert("Gagal mengirim pengajuan: " + error.message);

  e.target.reset();
  const fb = document.getElementById("loan-feedback");
  fb.textContent = "Pengajuan peminjaman berhasil dikirim! Menunggu persetujuan Admin/Moderator.";
  fb.classList.remove("hidden");
  setTimeout(() => fb.classList.add("hidden"), 4000);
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
  if (error || !data) {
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
    b.classList.remove("bg-white", "text-ssc-navy");
    b.classList.add("bg-ssc-navy", "text-white", "border", "border-white/20");
  });
  const active = document.querySelector(`[data-tab="${tab}"]`);
  active.classList.remove("bg-ssc-navy", "text-white", "border", "border-white/20");
  active.classList.add("bg-white", "text-ssc-navy");
}

// --- ADMIN: LOG KELUAR-MASUK ---
async function renderAdminLogs() {
  const tbody = document.getElementById("admin-log-list");
  const { data } = await sb.from("loans").select("*").order("id", { ascending: false });
  if (!data) return;

  tbody.innerHTML = data.map(l => {
    let actions = `<span class="text-xs text-white/50">Selesai</span>`;
    if (l.status === "Menunggu") {
      actions = `
        <button onclick="updateLoanStatus(${l.id}, ${l.equipment_id}, 'Dipinjam', '${l.borrower}', '${l.end_date}')" class="text-xs font-bold px-2.5 py-1 rounded bg-white text-ssc-navy mr-1">Setujui</button>
        <button onclick="updateLoanStatus(${l.id}, ${l.equipment_id}, 'Ditolak', '${l.borrower}', '${l.end_date}')" class="text-xs font-bold px-2.5 py-1 rounded border border-white/30 text-white">Tolak</button>
      `;
    } else if (l.status === "Dipinjam") {
      actions = `<button onclick="updateLoanStatus(${l.id}, ${l.equipment_id}, 'Kembali', '${l.borrower}', '${l.end_date}')" class="text-xs font-bold px-2.5 py-1 rounded bg-blue-500 text-white">Tandai Kembali</button>`;
    }

    return `
      <tr>
        <td class="px-4 py-3">
          <div class="font-bold">${l.borrower}</div>
          <div class="text-xs text-blue-200">${l.phone} • ${l.note}</div>
        </td>
        <td class="px-4 py-3">${l.equipment_name}</td>
        <td class="px-4 py-3 text-xs text-blue-200">${l.start_date} s/d ${l.end_date}</td>
        <td class="px-4 py-3 text-xs font-extrabold uppercase">${l.status}</td>
        <td class="px-4 py-3">${actions}</td>
      </tr>
    `;
  }).join("");
}

async function updateLoanStatus(loanId, equipmentId, newStatus, borrower, endDate) {
  await sb.from("loans").update({ status: newStatus }).eq("id", loanId);

  if (equipmentId) {
    if (newStatus === "Dipinjam") {
      await sb.from("equipment").update({
        status: "Tidak Tersedia",
        note: `Dipinjam oleh ${borrower} (kembali ${endDate})`
      }).eq("id", equipmentId);
    } else if (newStatus === "Kembali") {
      await sb.from("equipment").update({
        status: "Ready",
        note: `Dikembalikan pada ${new Date().toLocaleDateString("id-ID")}`
      }).eq("id", equipmentId);
    }
  }
  renderAdminLogs();
  renderAdminEquipment();
}

// --- ADMIN: KELOLA ALAT ---
async function addEquipment(e) {
  e.preventDefault();
  const { error } = await sb.from("equipment").insert([{
    code: document.getElementById("new-alat-code").value,
    name: document.getElementById("new-alat-name").value,
    category: document.getElementById("new-alat-cat").value,
    status: "Ready",
    note: "Ditambahkan oleh " + currentUser.username
  }]);
  if (error) return alert(error.message);
  e.target.reset();
  renderAdminEquipment();
}

async function toggleEquipmentStatus(id, currentStatus) {
  const nextStatus = currentStatus === "Ready" ? "Tidak Tersedia" : "Ready";
  await sb.from("equipment").update({ status: nextStatus }).eq("id", id);
  renderAdminEquipment();
}

async function renderAdminEquipment() {
  const tbody = document.getElementById("admin-alat-list");
  const { data } = await sb.from("equipment").select("*").order("id", { ascending: true });
  if (!data) return;

  tbody.innerHTML = data.map(e => `
    <tr>
      <td class="px-4 py-3 font-mono text-xs text-blue-200">${e.code}</td>
      <td class="px-4 py-3 font-semibold">${e.name}</td>
      <td class="px-4 py-3 text-xs font-bold uppercase">${e.status}</td>
      <td class="px-4 py-3">
        <button onclick="toggleEquipmentStatus(${e.id}, '${e.status}')" class="text-xs font-bold px-3 py-1 rounded border border-white/30 hover:bg-white hover:text-ssc-navy transition">Ubah Status</button>
      </td>
    </tr>
  `).join("");
}

// --- ADMIN: KELOLA TALENT ---
async function addTalent(e) {
  e.preventDefault();
  const { error } = await sb.from("talents").insert([{
    name: document.getElementById("new-talent-name").value,
    role: document.getElementById("new-talent-role").value,
    contact: document.getElementById("new-talent-contact").value
  }]);
  if (error) return alert(error.message);
  e.target.reset();
  renderAdminTalents();
}

async function deleteTalent(id) {
  await sb.from("talents").delete().eq("id", id);
  renderAdminTalents();
}

async function renderAdminTalents() {
  const container = document.getElementById("admin-talent-list");
  const { data } = await sb.from("talents").select("*").order("id", { ascending: false });
  if (!data) return;

  container.innerHTML = data.map(t => `
    <div class="flex items-center justify-between bg-ssc-navy/70 border border-white/15 rounded-lg px-4 py-3 text-sm">
      <div><strong>${t.name}</strong> <span class="text-blue-200 text-xs font-bold uppercase ml-2">${t.role}</span> <span class="text-white/70 text-xs ml-2">${t.contact}</span></div>
      <button onclick="deleteTalent(${t.id})" class="text-xs font-bold text-rose-300 hover:underline">Hapus</button>
    </div>
  `).join("");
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

async function deleteUser(username) {
  if (username === "owner") return;
  await sb.from("users").delete().eq("username", username);
  renderAdminUsers();
}

async function renderAdminUsers() {
  const container = document.getElementById("admin-user-list");
  const { data } = await sb.from("users").select("username, role").order("id", { ascending: true });
  if (!data) return;

  container.innerHTML = data.map(u => `
    <div class="flex items-center justify-between bg-ssc-navy/70 border border-white/15 rounded-lg px-4 py-3 text-sm">
      <div><strong>${u.username}</strong> <span class="text-[10px] font-bold uppercase ml-2 px-2 py-0.5 rounded bg-white text-ssc-navy">${u.role}</span></div>
      ${u.role !== "Owner" ? `<button onclick="deleteUser('${u.username}')" class="text-xs font-bold text-rose-300 hover:underline">Hapus</button>` : `<span class="text-xs text-blue-200">Utama</span>`}
    </div>
  `).join("");
}

// Load awal
renderTalents();
