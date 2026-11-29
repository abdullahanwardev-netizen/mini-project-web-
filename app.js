/* ===========================================================
   Pawsome Home — frontend (vanilla JS, talks to /api/*.php)
   =========================================================== */
// The API is PHP, so the page must be served by Apache/PHP (XAMPP), not by
// VS Code Live Server (port 5500/5501) or opened as a file:// — neither can run PHP.
const XAMPP_URL = 'http://localhost/pet-adoption/';
if (location.protocol === 'file:' || ['5500', '5501'].includes(location.port)) {
  location.replace(XAMPP_URL + location.hash);
}

const API = 'api/';
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const state = {
  admin: false,
  username: null,
  pets: [],
  adminPets: [],
  reqFilter: 'pending',
  adminTab: 'listings',
};

const TYPE_EMOJI = { Dog: '🐶', Cat: '🐱', Rabbit: '🐰', Bird: '🦜', Other: '🐾' };

/* ---------------- helpers ---------------- */
async function api(path, { method = 'GET', body, form } = {}) {
  const opts = { method, credentials: 'same-origin', headers: {} };
  if (form) opts.body = form;
  else if (body !== undefined) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  let res, data;
  try {
    res = await fetch(API + path, opts);
    data = await res.json();
  } catch {
    throw new Error(`Could not reach the PHP API. Start Apache + MySQL in XAMPP and open ${XAMPP_URL}`);
  }
  if (!res.ok) {
    if (res.status === 401 && state.admin) { state.admin = false; route(); }
    throw new Error(data.error || 'Something went wrong.');
  }
  return data;
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function formatAge(m) {
  m = Number(m);
  if (m < 12) return `${m} month${m === 1 ? '' : 's'}`;
  const y = Math.floor(m / 12);
  return `${y} year${y === 1 ? '' : 's'}`;
}
function ageGroup(m) {
  if (m < 12) return 'Baby';
  if (m < 36) return 'Young';
  if (m < 96) return 'Adult';
  return 'Senior';
}
function formatDate(s) {
  if (!s) return '';
  const d = new Date(s.replace(' ', 'T'));
  return isNaN(d) ? s : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}
function placeholder(type) {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 400 300'><rect width='400' height='300' fill='#ffedd5'/><text x='200' y='175' font-size='110' text-anchor='middle'>${TYPE_EMOJI[type] || '🐾'}</text></svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}
function img(pet, cls, src = pet.photo) {
  const type = pet.type || pet.pet_type;
  return `<img src="${esc(src || placeholder(type))}" data-type="${esc(type)}" alt="${esc(pet.name || pet.pet_name)}" loading="lazy" class="${cls}" onerror="petImgFallback(this)">`;
}
window.petImgFallback = (el) => { el.onerror = null; el.src = placeholder(el.dataset.type); };

function toast(msg, kind = 'success') {
  const colors = { success: 'bg-emerald-600', error: 'bg-red-600', info: 'bg-gray-900' };
  const el = document.createElement('div');
  el.className = `toast-enter ${colors[kind]} text-white px-4 py-3 rounded-xl shadow-lg text-sm font-semibold max-w-xs`;
  el.textContent = msg;
  $('#toasts').appendChild(el);
  setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity .3s'; }, 3200);
  setTimeout(() => el.remove(), 3600);
}

function openModal(html) {
  $('#modal-content').innerHTML = html;
  $('#modal').classList.remove('hidden');
  document.body.style.overflow = 'hidden';
}
function closeModal() {
  $('#modal').classList.add('hidden');
  $('#modal-content').innerHTML = '';
  document.body.style.overflow = '';
}

function setBusy(btn, busy, label) {
  if (!btn) return;
  if (busy) { btn.dataset.label = btn.textContent; btn.textContent = label || 'Saving…'; btn.disabled = true; btn.classList.add('opacity-60'); }
  else { btn.textContent = btn.dataset.label || btn.textContent; btn.disabled = false; btn.classList.remove('opacity-60'); }
}

const statusBadge = {
  available: '<span class="bg-emerald-100 text-emerald-700 text-xs font-bold px-2.5 py-1 rounded-full">Available</span>',
  adopted: '<span class="bg-gray-200 text-gray-600 text-xs font-bold px-2.5 py-1 rounded-full">Adopted</span>',
  pending: '<span class="bg-amber-100 text-amber-700 text-xs font-bold px-2.5 py-1 rounded-full">Pending review</span>',
  approved: '<span class="bg-emerald-100 text-emerald-700 text-xs font-bold px-2.5 py-1 rounded-full">Approved</span>',
  rejected: '<span class="bg-red-100 text-red-700 text-xs font-bold px-2.5 py-1 rounded-full">Not approved</span>',
};

const inputCls = 'mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 bg-white focus:border-brand-500 focus:ring-2 focus:ring-brand-100';

/* ---------------- routing ---------------- */
function route() {
  const hash = location.hash.replace(/^#/, '') || '/';
  const view = hash.startsWith('/admin') ? 'admin' : hash.startsWith('/track') ? 'track' : 'home';
  closeModal();
  ['home', 'track', 'admin'].forEach((v) => $(`#view-${v}`).classList.toggle('hidden', v !== view));
  $$('[data-nav]').forEach((a) => {
    const on = a.dataset.nav === view;
    a.classList.toggle('bg-brand-100', on);
    a.classList.toggle('text-brand-700', on);
  });
  if (view === 'admin') renderAdmin();
  if (view === 'home') { const m = hash.match(/^\/pet\/(\d+)/); if (m) openPet(Number(m[1])); }
  if (hash !== 'pets') window.scrollTo(0, 0);
}

/* ===================== PUBLIC ===================== */
async function loadMeta() {
  try {
    const meta = await api('pets.php?meta=1');
    const fill = (sel, allLabel, values) => {
      const el = $(sel);
      const cur = el.value;
      el.innerHTML = `<option value="">${allLabel}</option>` + values.map((v) => `<option value="${esc(v)}">${esc(v)}</option>`).join('');
      el.value = values.includes(cur) ? cur : '';
    };
    fill('#f-type', 'All types', meta.types);
    fill('#f-city', 'All cities', meta.cities);
    const s = meta.stats;
    $('#hero-stats').innerHTML = [
      [s.available, 'Pets waiting'],
      [s.adopted, 'Happy adoptions'],
      [s.cities, 'Cities'],
    ].map(([n, l]) => `<div><dt class="font-display text-3xl font-bold text-brand-600">${n}</dt><dd class="text-sm text-gray-500">${l}</dd></div>`).join('');
  } catch (e) { toast(e.message, 'error'); }
}

let filterTimer;
function filterQuery() {
  const p = new URLSearchParams();
  const q = $('#f-search').value.trim();
  if (q) p.set('q', q);
  if ($('#f-type').value) p.set('type', $('#f-type').value);
  if ($('#f-age').value) p.set('age', $('#f-age').value);
  if ($('#f-city').value) p.set('city', $('#f-city').value);
  if ($('#f-available').checked) p.set('available', '1');
  return p.toString();
}

async function loadPets() {
  $('#pet-grid').innerHTML = Array(4).fill('<div class="bg-white rounded-2xl h-80 animate-pulse border border-orange-100"></div>').join('');
  try {
    state.pets = await api('pets.php?' + filterQuery());
    renderPets();
  } catch (e) {
    $('#pet-grid').innerHTML = `<p class="col-span-full text-center text-red-600 py-10">${esc(e.message)}</p>`;
  }
}

function renderPets() {
  const pets = state.pets;
  $('#result-count').textContent = `${pets.length} pet${pets.length === 1 ? '' : 's'} found`;
  $('#empty-state').classList.toggle('hidden', pets.length > 0);
  $('#pet-grid').innerHTML = pets.map((p) => `
    <article class="group bg-white rounded-2xl overflow-hidden border border-orange-100 shadow-sm hover:shadow-xl hover:-translate-y-1 transition flex flex-col ${p.status === 'adopted' ? 'opacity-75' : ''}">
      <button data-action="view-pet" data-id="${p.id}" class="relative block aspect-[4/3] overflow-hidden bg-brand-100">
        ${img(p, 'w-full h-full object-cover group-hover:scale-105 transition duration-500')}
        <span class="absolute top-3 left-3">${statusBadge[p.status]}</span>
        <span class="absolute top-3 right-3 bg-white/90 text-lg w-9 h-9 grid place-items-center rounded-full">${TYPE_EMOJI[p.type] || '🐾'}</span>
      </button>
      <div class="p-4 flex flex-col flex-1">
        <div class="flex items-baseline justify-between gap-2">
          <h3 class="font-display text-xl font-semibold">${esc(p.name)}</h3>
          <span class="text-xs font-bold text-gray-400">${p.gender === 'Male' ? '♂' : '♀'} ${esc(p.gender)}</span>
        </div>
        <p class="text-sm text-gray-500">${esc(p.breed || p.type)}</p>
        <div class="flex flex-wrap gap-1.5 mt-3 text-xs font-semibold">
          <span class="bg-brand-50 text-brand-700 px-2 py-1 rounded-md">${formatAge(p.age_months)} · ${ageGroup(p.age_months)}</span>
          <span class="bg-gray-100 text-gray-600 px-2 py-1 rounded-md">📍 ${esc(p.city)}</span>
        </div>
        <button data-action="view-pet" data-id="${p.id}" class="mt-auto pt-4 w-full">
          <span class="block w-full text-center font-bold text-sm py-2.5 rounded-xl ${p.status === 'available' ? 'bg-brand-600 hover:bg-brand-700 text-white' : 'bg-gray-100 text-gray-500'}">${p.status === 'available' ? `Meet ${esc(p.name)}` : 'View profile'}</span>
        </button>
      </div>
    </article>`).join('');
}

async function openPet(id) {
  let p = state.pets.find((x) => x.id === id);
  try { if (!p) p = await api('pets.php?id=' + id); } catch (e) { toast(e.message, 'error'); return; }
  const trait = (on, label) => `<li class="flex items-center gap-2 ${on ? '' : 'text-gray-400 line-through'}"><span>${on ? '✅' : '⬜'}</span>${label}</li>`;
  openModal(`
    <div class="grid md:grid-cols-2">
      <div class="aspect-square md:aspect-auto md:h-full bg-brand-100 rounded-t-2xl md:rounded-l-2xl md:rounded-tr-none overflow-hidden">
        ${img(p, 'w-full h-full object-cover')}
      </div>
      <div class="p-6">
        <div class="flex items-center gap-2 mb-1">${statusBadge[p.status]}<span class="text-xs text-gray-400 font-semibold">${esc(p.type)}</span></div>
        <h2 class="font-display text-3xl font-bold">${esc(p.name)}</h2>
        <p class="text-gray-500">${esc(p.breed)}</p>
        <dl class="grid grid-cols-2 gap-3 my-5 text-sm">
          <div class="bg-brand-50 rounded-xl p-3"><dt class="text-gray-500 text-xs">Age</dt><dd class="font-bold">${formatAge(p.age_months)}</dd></div>
          <div class="bg-brand-50 rounded-xl p-3"><dt class="text-gray-500 text-xs">Gender</dt><dd class="font-bold">${esc(p.gender)}</dd></div>
          <div class="bg-brand-50 rounded-xl p-3"><dt class="text-gray-500 text-xs">Size</dt><dd class="font-bold">${esc(p.size)}</dd></div>
          <div class="bg-brand-50 rounded-xl p-3"><dt class="text-gray-500 text-xs">City</dt><dd class="font-bold">${esc(p.city)}</dd></div>
        </dl>
        <p class="text-gray-700 leading-relaxed">${esc(p.description)}</p>
        <ul class="mt-4 space-y-1 text-sm font-semibold">
          ${trait(p.vaccinated, 'Vaccinated')}${trait(p.neutered, 'Spayed / neutered')}${trait(p.good_with_kids, 'Good with kids')}
        </ul>
        ${p.status === 'available'
          ? `<button data-action="adopt" data-id="${p.id}" class="mt-6 w-full bg-brand-600 hover:bg-brand-700 text-white font-bold py-3 rounded-xl">Request to adopt ${esc(p.name)}</button>`
          : `<p class="mt-6 bg-gray-100 text-gray-600 text-center font-semibold py-3 rounded-xl">${esc(p.name)} has found a home 💛</p>`}
      </div>
    </div>`);
}

function openAdoptForm(id) {
  const p = state.pets.find((x) => x.id === id) || { id, name: 'this pet' };
  openModal(`
    <form id="adopt-form" class="p-6 sm:p-8" novalidate>
      <input type="hidden" name="pet_id" value="${p.id}">
      <p class="text-sm font-bold text-brand-600 uppercase tracking-wider">Adoption request</p>
      <h2 class="font-display text-2xl font-bold mb-1">Tell us about yourself</h2>
      <p class="text-gray-500 text-sm mb-6">You're applying to adopt <strong>${esc(p.name)}</strong>. Our team reviews every request within 2–3 days.</p>
      <div class="grid sm:grid-cols-2 gap-4">
        <label class="text-sm font-semibold text-gray-600">Full name *<input name="full_name" required maxlength="100" class="${inputCls}"></label>
        <label class="text-sm font-semibold text-gray-600">Email *<input name="email" type="email" required maxlength="150" class="${inputCls}"></label>
        <label class="text-sm font-semibold text-gray-600">Phone *<input name="phone" type="tel" required minlength="7" maxlength="30" class="${inputCls}"></label>
        <label class="text-sm font-semibold text-gray-600">Your city *<input name="city" required maxlength="80" class="${inputCls}"></label>
        <label class="text-sm font-semibold text-gray-600">Home type *
          <select name="home_type" required class="${inputCls}"><option value="">Choose…</option><option>House</option><option>Apartment</option><option>Other</option></select>
        </label>
        <label class="text-sm font-semibold text-gray-600 flex items-center gap-2 sm:mt-6 cursor-pointer"><input type="checkbox" name="has_pets" class="w-4 h-4 accent-orange-600"> I have other pets at home</label>
        <label class="sm:col-span-2 text-sm font-semibold text-gray-600">Why would you be a great match?<textarea name="message" rows="4" maxlength="2000" class="${inputCls}" placeholder="Your routine, experience with pets, who lives with you…"></textarea></label>
      </div>
      <p id="adopt-error" class="hidden mt-4 text-sm text-red-600 font-semibold"></p>
      <div class="mt-6 flex gap-3 justify-end">
        <button type="button" data-action="view-pet" data-id="${p.id}" class="px-5 py-2.5 rounded-xl font-bold border border-gray-200 hover:bg-gray-50">Back</button>
        <button class="px-6 py-2.5 rounded-xl font-bold bg-brand-600 hover:bg-brand-700 text-white">Submit request</button>
      </div>
    </form>`);
}

async function submitAdopt(form) {
  const err = $('#adopt-error');
  err.classList.add('hidden');
  if (!form.checkValidity()) {
    const bad = form.querySelector(':invalid');
    err.textContent = `Please check the "${bad.closest('label').firstChild.textContent.replace('*', '').trim()}" field.`;
    err.classList.remove('hidden');
    bad.focus();
    return;
  }
  const fd = new FormData(form);
  const body = Object.fromEntries(fd);
  body.pet_id = Number(body.pet_id);
  body.has_pets = fd.has('has_pets');
  const btn = form.querySelector('button:not([type])');
  setBusy(btn, true, 'Sending…');
  try {
    const res = await api('requests.php', { method: 'POST', body });
    openModal(`
      <div class="p-8 text-center">
        <div class="text-6xl mb-3">🎉</div>
        <h2 class="font-display text-2xl font-bold">Request received!</h2>
        <p class="text-gray-600 mt-2">We'll review your application and get back to you at <strong>${esc(body.email)}</strong>.</p>
        <div class="mt-5 inline-block bg-brand-50 border border-brand-200 rounded-xl px-6 py-3">
          <p class="text-xs text-gray-500 font-semibold uppercase">Your reference</p>
          <p class="font-display text-2xl font-bold text-brand-700 tracking-wider">${esc(res.reference)}</p>
        </div>
        <p class="text-sm text-gray-500 mt-3">Save this — you'll need it to track your request.</p>
        <div class="mt-6 flex gap-3 justify-center">
          <a href="#/track" data-action="close-modal" class="px-5 py-2.5 rounded-xl font-bold border border-gray-200 hover:bg-gray-50">Track request</a>
          <button data-action="close-modal" class="px-5 py-2.5 rounded-xl font-bold bg-brand-600 text-white hover:bg-brand-700">Keep browsing</button>
        </div>
      </div>`);
  } catch (e) {
    setBusy(btn, false);
    err.textContent = e.message;
    err.classList.remove('hidden');
  }
}

async function trackRequest(e) {
  e.preventDefault();
  const out = $('#track-results');
  const email = $('#track-email').value.trim();
  const ref = $('#track-ref').value.trim().toUpperCase();
  out.innerHTML = '<p class="text-gray-500">Looking up…</p>';
  try {
    const r = await api(`requests.php?email=${encodeURIComponent(email)}&reference=${encodeURIComponent(ref)}`);
    const msg = {
      pending: "Our team is reviewing your application. We'll be in touch soon.",
      approved: `Congratulations! You've been approved to adopt ${esc(r.pet_name)}. We'll contact you to arrange pickup.`,
      rejected: "Unfortunately this application wasn't approved. There are many other pets who'd love to meet you!",
    }[r.status];
    out.innerHTML = `
      <div class="bg-white rounded-2xl border border-orange-100 shadow-sm p-5 flex gap-4">
        ${img({ type: r.pet_type, name: r.pet_name }, 'w-24 h-24 rounded-xl object-cover flex-shrink-0', r.pet_photo)}
        <div class="min-w-0">
          <div class="flex flex-wrap items-center gap-2">${statusBadge[r.status]}<span class="text-xs text-gray-400 font-mono">${esc(r.reference)}</span></div>
          <h3 class="font-display text-xl font-semibold mt-1">${esc(r.pet_name)} <span class="text-sm text-gray-400 font-body">· ${esc(r.pet_city)}</span></h3>
          <p class="text-sm text-gray-600 mt-1">${msg}</p>
          ${r.admin_note ? `<p class="text-sm mt-2 bg-gray-50 rounded-lg p-2"><strong>Note from shelter:</strong> ${esc(r.admin_note)}</p>` : ''}
          <p class="text-xs text-gray-400 mt-2">Submitted ${formatDate(r.created_at)}${r.reviewed_at ? ` · Reviewed ${formatDate(r.reviewed_at)}` : ''}</p>
        </div>
      </div>`;
  } catch (err) {
    out.innerHTML = `<p class="text-red-600 font-semibold">${esc(err.message)}</p>`;
  }
}

/* ===================== ADMIN ===================== */
async function checkAuth() {
  try {
    const r = await api('auth.php');
    state.admin = r.admin;
    state.username = r.username;
  } catch { state.admin = false; }
}

function renderAdmin() {
  $('#admin-login').classList.toggle('hidden', state.admin);
  $('#admin-dashboard').classList.toggle('hidden', !state.admin);
  if (!state.admin) { setTimeout(() => $('#login-username').focus(), 50); return; }
  $('#admin-user').textContent = state.username ? `Signed in as ${state.username}` : '';
  switchTab(state.adminTab);
  loadAdminPets();
  loadRequests();
}

async function login(e) {
  e.preventDefault();
  const err = $('#login-error');
  err.classList.add('hidden');
  const btn = e.target.querySelector('button');
  setBusy(btn, true, 'Signing in…');
  try {
    const r = await api('auth.php', { method: 'POST', body: { action: 'login', username: $('#login-username').value, password: $('#login-password').value } });
    state.admin = true;
    state.username = r.username;
    $('#login-password').value = '';
    renderAdmin();
  } catch (ex) {
    err.textContent = ex.message;
    err.classList.remove('hidden');
  } finally { setBusy(btn, false); }
}

async function logout() {
  await api('auth.php', { method: 'POST', body: { action: 'logout' } }).catch(() => {});
  state.admin = false;
  renderAdmin();
  toast('Logged out', 'info');
}

function switchTab(tab) {
  state.adminTab = tab;
  $$('.admin-tab').forEach((b) => {
    const on = b.dataset.tab === tab;
    b.classList.toggle('border-brand-600', on);
    b.classList.toggle('text-brand-700', on);
    b.classList.toggle('border-transparent', !on);
    b.classList.toggle('text-gray-500', !on);
  });
  $('#tab-listings').classList.toggle('hidden', tab !== 'listings');
  $('#tab-requests').classList.toggle('hidden', tab !== 'requests');
}

async function loadAdminPets() {
  try {
    state.adminPets = await api('pets.php');
    renderAdminPets();
    renderAdminStats();
  } catch (e) { toast(e.message, 'error'); }
}

let reqCounts = {};
function renderAdminStats() {
  const pets = state.adminPets;
  const card = (n, label, icon, color) => `
    <div class="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 flex items-center gap-4">
      <div class="w-12 h-12 rounded-xl ${color} grid place-items-center text-2xl">${icon}</div>
      <div><p class="font-display text-2xl font-bold">${n}</p><p class="text-sm text-gray-500">${label}</p></div>
    </div>`;
  $('#admin-stats').innerHTML =
    card(pets.length, 'Total listings', '📋', 'bg-blue-50') +
    card(pets.filter((p) => p.status === 'available').length, 'Available', '🏠', 'bg-emerald-50') +
    card(pets.filter((p) => p.status === 'adopted').length, 'Adopted', '💛', 'bg-amber-50') +
    card(reqCounts.pending || 0, 'Pending requests', '📨', 'bg-brand-50');
}

function renderAdminPets() {
  const q = $('#admin-pet-search').value.trim().toLowerCase();
  const pets = state.adminPets.filter((p) => !q || [p.name, p.breed, p.city, p.type].join(' ').toLowerCase().includes(q));
  $('#admin-pet-rows').innerHTML = pets.length ? pets.map((p) => `
    <tr class="hover:bg-gray-50">
      <td class="px-4 py-3"><div class="flex items-center gap-3">${img(p, 'w-11 h-11 rounded-lg object-cover flex-shrink-0')}<div><p class="font-bold">${esc(p.name)}</p><p class="text-xs text-gray-500">${esc(p.breed)}</p></div></div></td>
      <td class="px-4 py-3">${TYPE_EMOJI[p.type]} ${esc(p.type)}</td>
      <td class="px-4 py-3 whitespace-nowrap">${formatAge(p.age_months)}</td>
      <td class="px-4 py-3">${esc(p.city)}</td>
      <td class="px-4 py-3">${statusBadge[p.status]}</td>
      <td class="px-4 py-3">${p.pending_requests ? `<button data-action="goto-requests" class="text-brand-700 font-bold hover:underline">${p.pending_requests} pending</button>` : `<span class="text-gray-400">${p.total_requests || 0} total</span>`}</td>
      <td class="px-4 py-3 text-right whitespace-nowrap">
        <button data-action="edit-pet" data-id="${p.id}" class="px-3 py-1.5 rounded-lg font-bold text-blue-700 hover:bg-blue-50">Edit</button>
        <button data-action="delete-pet" data-id="${p.id}" class="px-3 py-1.5 rounded-lg font-bold text-red-600 hover:bg-red-50">Delete</button>
      </td>
    </tr>`).join('') : '<tr><td colspan="7" class="px-4 py-10 text-center text-gray-400">No listings found.</td></tr>';
}

function openPetForm(id) {
  const p = id ? state.adminPets.find((x) => x.id === id) : {
    name: '', type: 'Dog', breed: '', age_months: 12, gender: 'Male', size: 'Medium', city: '', photo: '',
    description: '', vaccinated: 1, neutered: 0, good_with_kids: 1, status: 'available',
  };
  const opt = (list, cur) => list.map((v) => `<option ${v === cur ? 'selected' : ''}>${v}</option>`).join('');
  const chk = (name, label) => `<label class="flex items-center gap-2 text-sm font-semibold text-gray-600 cursor-pointer"><input type="checkbox" name="${name}" value="1" ${p[name] ? 'checked' : ''} class="w-4 h-4 accent-orange-600">${label}</label>`;
  const isUpload = p.photo && !/^https?:/i.test(p.photo);
  openModal(`
    <form id="pet-form" data-id="${id || ''}" class="p-6 sm:p-8">
      <h2 class="font-display text-2xl font-bold mb-6">${id ? `Edit ${esc(p.name)}` : 'Add a new pet'}</h2>
      <div class="grid sm:grid-cols-2 gap-4">
        <label class="text-sm font-semibold text-gray-600">Name *<input name="name" required maxlength="80" value="${esc(p.name)}" class="${inputCls}"></label>
        <label class="text-sm font-semibold text-gray-600">Type *<select name="type" class="${inputCls}">${opt(['Dog', 'Cat', 'Rabbit', 'Bird', 'Other'], p.type)}</select></label>
        <label class="text-sm font-semibold text-gray-600">Breed<input name="breed" maxlength="100" value="${esc(p.breed)}" class="${inputCls}"></label>
        <label class="text-sm font-semibold text-gray-600">Age (months) *<input name="age_months" type="number" min="0" max="400" required value="${p.age_months}" class="${inputCls}"></label>
        <label class="text-sm font-semibold text-gray-600">Gender<select name="gender" class="${inputCls}">${opt(['Male', 'Female'], p.gender)}</select></label>
        <label class="text-sm font-semibold text-gray-600">Size<select name="size" class="${inputCls}">${opt(['Small', 'Medium', 'Large'], p.size)}</select></label>
        <label class="text-sm font-semibold text-gray-600">City *<input name="city" required maxlength="80" value="${esc(p.city)}" class="${inputCls}" list="city-list"></label>
        <label class="text-sm font-semibold text-gray-600">Status<select name="status" class="${inputCls}"><option value="available" ${p.status === 'available' ? 'selected' : ''}>Available</option><option value="adopted" ${p.status === 'adopted' ? 'selected' : ''}>Adopted</option></select></label>
        <div class="sm:col-span-2 grid sm:grid-cols-[96px_1fr] gap-4 items-start">
          <div id="photo-preview" class="w-24 h-24 rounded-xl overflow-hidden bg-brand-100">${img(p, 'w-full h-full object-cover')}</div>
          <div class="space-y-2">
            <label class="block text-sm font-semibold text-gray-600">Photo URL<input name="photo_url" type="text" value="${esc(isUpload ? '' : p.photo)}" placeholder="https://…" class="${inputCls}"></label>
            <label class="block text-sm font-semibold text-gray-600">…or upload an image (JPG/PNG/WEBP, max 3 MB)
              <input name="photo_file" type="file" accept="image/jpeg,image/png,image/webp,image/gif" class="mt-1 block w-full text-sm file:mr-3 file:py-2 file:px-4 file:rounded-lg file:border-0 file:bg-brand-100 file:text-brand-700 file:font-bold hover:file:bg-brand-200">
            </label>
          </div>
        </div>
        <label class="sm:col-span-2 text-sm font-semibold text-gray-600">Description<textarea name="description" rows="3" maxlength="2000" class="${inputCls}">${esc(p.description)}</textarea></label>
        <div class="sm:col-span-2 flex flex-wrap gap-5">${chk('vaccinated', 'Vaccinated')}${chk('neutered', 'Spayed / neutered')}${chk('good_with_kids', 'Good with kids')}</div>
      </div>
      <datalist id="city-list">${[...new Set(state.adminPets.map((x) => x.city))].map((c) => `<option value="${esc(c)}">`).join('')}</datalist>
      <p id="pet-form-error" class="hidden mt-4 text-sm text-red-600 font-semibold"></p>
      <div class="mt-6 flex gap-3 justify-end">
        <button type="button" data-action="close-modal" class="px-5 py-2.5 rounded-xl font-bold border border-gray-200 hover:bg-gray-50">Cancel</button>
        <button class="px-6 py-2.5 rounded-xl font-bold bg-brand-600 hover:bg-brand-700 text-white">${id ? 'Save changes' : 'Add pet'}</button>
      </div>
    </form>`);
}

async function savePet(form) {
  const id = form.dataset.id;
  const err = $('#pet-form-error');
  err.classList.add('hidden');
  const fd = new FormData(form);
  ['vaccinated', 'neutered', 'good_with_kids'].forEach((k) => fd.set(k, fd.has(k) ? '1' : '0'));
  const file = fd.get('photo_file');
  if (!file || !file.size) fd.delete('photo_file');
  const btn = form.querySelector('button:not([type])');
  setBusy(btn, true);
  try {
    await api('pets.php' + (id ? `?id=${id}` : ''), { method: 'POST', form: fd });
    closeModal();
    toast(id ? 'Listing updated' : 'Pet added');
    refreshAll();
  } catch (e) {
    setBusy(btn, false);
    err.textContent = e.message;
    err.classList.remove('hidden');
  }
}

async function deletePet(id) {
  const p = state.adminPets.find((x) => x.id === id);
  openModal(`
    <div class="p-8">
      <h2 class="font-display text-2xl font-bold">Delete ${esc(p?.name)}?</h2>
      <p class="text-gray-600 mt-2">This permanently removes the listing and all of its adoption requests.</p>
      <div class="mt-6 flex gap-3 justify-end">
        <button data-action="close-modal" class="px-5 py-2.5 rounded-xl font-bold border border-gray-200 hover:bg-gray-50">Cancel</button>
        <button data-action="confirm-delete" data-id="${id}" class="px-5 py-2.5 rounded-xl font-bold bg-red-600 hover:bg-red-700 text-white">Delete</button>
      </div>
    </div>`);
}

async function confirmDelete(id, btn) {
  setBusy(btn, true, 'Deleting…');
  try {
    await api('pets.php?id=' + id, { method: 'DELETE' });
    closeModal();
    toast('Listing deleted');
    refreshAll();
  } catch (e) { setBusy(btn, false); toast(e.message, 'error'); }
}

async function loadRequests() {
  $$('.req-chip').forEach((b) => {
    const on = b.dataset.reqFilter === state.reqFilter;
    b.className = `req-chip px-4 py-1.5 rounded-full text-sm font-bold border ${on ? 'bg-gray-900 text-white border-gray-900' : 'bg-white border-gray-200 hover:border-gray-400'}`;
  });
  try {
    const { requests, counts } = await api('requests.php?status=' + state.reqFilter);
    reqCounts = counts;
    $('#pending-badge').textContent = counts.pending || '';
    $('#pending-badge').classList.toggle('hidden', !counts.pending);
    renderAdminStats();
    $('#admin-requests').innerHTML = requests.length ? requests.map((r) => `
      <article class="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
        <div class="flex gap-4">
          ${img({ type: r.pet_type, name: r.pet_name }, 'w-16 h-16 rounded-xl object-cover flex-shrink-0', r.pet_photo)}
          <div class="flex-1 min-w-0">
            <div class="flex flex-wrap items-center gap-2">${statusBadge[r.status]}<span class="text-xs text-gray-400 font-mono">${esc(r.reference)}</span><span class="text-xs text-gray-400">· ${formatDate(r.created_at)}</span></div>
            <h3 class="font-bold mt-1">${esc(r.full_name)} <span class="font-normal text-gray-500">wants to adopt</span> ${esc(r.pet_name)}</h3>
            ${r.pet_status === 'adopted' && r.status === 'pending' ? '<p class="text-xs text-red-600 font-semibold">Pet already marked adopted</p>' : ''}
          </div>
        </div>
        <dl class="grid grid-cols-2 gap-x-4 gap-y-1 text-sm mt-4">
          <div><dt class="text-xs text-gray-400">Email</dt><dd class="truncate"><a href="mailto:${esc(r.email)}" class="text-blue-700 hover:underline">${esc(r.email)}</a></dd></div>
          <div><dt class="text-xs text-gray-400">Phone</dt><dd>${esc(r.phone)}</dd></div>
          <div><dt class="text-xs text-gray-400">City</dt><dd>${esc(r.city)}</dd></div>
          <div><dt class="text-xs text-gray-400">Home</dt><dd>${esc(r.home_type)} · ${r.has_pets ? 'has other pets' : 'no other pets'}</dd></div>
        </dl>
        ${r.message ? `<p class="text-sm text-gray-700 bg-gray-50 rounded-lg p-3 mt-3 whitespace-pre-line">${esc(r.message)}</p>` : ''}
        ${r.admin_note ? `<p class="text-sm mt-3"><strong>Note:</strong> ${esc(r.admin_note)}</p>` : ''}
        ${r.status === 'pending' ? `
          <div class="mt-4 flex flex-col sm:flex-row gap-2">
            <input data-note="${r.id}" maxlength="500" placeholder="Optional note to applicant" class="flex-1 rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-brand-500">
            <div class="flex gap-2">
              <button data-action="review" data-status="rejected" data-id="${r.id}" class="flex-1 px-4 py-2 rounded-lg font-bold text-sm border border-red-200 text-red-600 hover:bg-red-50">Reject</button>
              <button data-action="review" data-status="approved" data-id="${r.id}" class="flex-1 px-4 py-2 rounded-lg font-bold text-sm bg-emerald-600 hover:bg-emerald-700 text-white">Approve</button>
            </div>
          </div>` : ''}
      </article>`).join('') : `<p class="lg:col-span-2 text-center text-gray-400 py-12">No ${state.reqFilter === 'all' ? '' : state.reqFilter} requests.</p>`;
  } catch (e) { toast(e.message, 'error'); }
}

async function reviewRequest(id, status, btn) {
  const note = $(`[data-note="${id}"]`)?.value || '';
  setBusy(btn, true, status === 'approved' ? 'Approving…' : 'Rejecting…');
  try {
    const r = await api('requests.php?id=' + id, { method: 'PATCH', body: { status, admin_note: note } });
    toast(status === 'approved'
      ? `Approved! Pet marked as adopted${r.auto_rejected ? ` · ${r.auto_rejected} other request(s) closed` : ''}.`
      : 'Request rejected', status === 'approved' ? 'success' : 'info');
    refreshAll();
  } catch (e) { setBusy(btn, false); toast(e.message, 'error'); }
}

function refreshAll() {
  loadMeta();
  loadPets();
  if (state.admin) { loadAdminPets(); loadRequests(); }
}

/* ---------------- events ---------------- */
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action],[data-tab],[data-req-filter]');
  if (!el) return;
  const id = Number(el.dataset.id);
  if (el.dataset.tab) return switchTab(el.dataset.tab);
  if (el.dataset.reqFilter) { state.reqFilter = el.dataset.reqFilter; return loadRequests(); }
  switch (el.dataset.action) {
    case 'view-pet': return openPet(id);
    case 'adopt': return openAdoptForm(id);
    case 'close-modal': return closeModal();
    case 'logout': return logout();
    case 'new-pet': return openPetForm(null);
    case 'edit-pet': return openPetForm(id);
    case 'delete-pet': return deletePet(id);
    case 'confirm-delete': return confirmDelete(id, el);
    case 'review': return reviewRequest(id, el.dataset.status, el);
    case 'goto-requests': state.reqFilter = 'pending'; switchTab('requests'); return loadRequests();
  }
});

document.addEventListener('submit', (e) => {
  if (e.target.id === 'adopt-form') { e.preventDefault(); submitAdopt(e.target); }
  if (e.target.id === 'pet-form') { e.preventDefault(); savePet(e.target); }
});

document.addEventListener('change', (e) => {
  if (e.target.name === 'photo_file' && e.target.files[0]) {
    const url = URL.createObjectURL(e.target.files[0]);
    $('#photo-preview').innerHTML = `<img src="${url}" class="w-full h-full object-cover">`;
  }
});

$('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') closeModal(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#modal').classList.contains('hidden')) closeModal(); });

$('#filters').addEventListener('input', () => { clearTimeout(filterTimer); filterTimer = setTimeout(loadPets, 250); });
$('#filters').addEventListener('change', () => { clearTimeout(filterTimer); loadPets(); });
$('#filters').addEventListener('reset', () => setTimeout(loadPets, 0));
$('#track-form').addEventListener('submit', trackRequest);
$('#login-form').addEventListener('submit', login);
$('#admin-pet-search').addEventListener('input', renderAdminPets);
window.addEventListener('hashchange', route);

/* ---------------- init ---------------- */
(async function init() {
  await Promise.all([checkAuth(), loadMeta()]);
  await loadPets();
  route();
})();
