/* ==========================================================================
   Smart Student Portal – Application Logic (Vanilla JavaScript)
   Handles Client-Side Hash Routing, LocalStorage Persistence, Live Validation,
   Dynamic Skill Inputs, Profile Completion, Directory Search, and Profile Views.
   ========================================================================== */

const STORAGE_KEY = 'smart_student_portal_records_v1';

const DEPARTMENTS = [
  'Computer Science & Engineering',
  'Information Technology',
  'Electronics & Communication',
  'Electrical & Electronics',
  'Mechanical Engineering',
  'Civil Engineering',
  'Artificial Intelligence & Data Science',
  'Business Administration',
  'Commerce & Finance',
  'Science & Humanities'
];

const YEARS_OF_STUDY = [
  '1st Year',
  '2nd Year',
  '3rd Year',
  '4th Year',
  'Postgraduate'
];

const GENDERS = ['Male', 'Female', 'Non-binary', 'Prefer not to say'];

/* ==========================================================================
   1. Storage & Data Helpers
   ========================================================================== */
function loadStudents() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveStudents(students) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(students));
  updateSidebarCount();
}

function getStudentById(id) {
  if (!id) return null;
  return loadStudents().find((s) => s.id === id) || null;
}

function generateId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `stu_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

async function hashPassword(password) {
  if (!password) return '';
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const encoded = new TextEncoder().encode(password);
      const digest = await crypto.subtle.digest('SHA-256', encoded);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // Fallback if subtle crypto is unavailable in a non-secure context
  }
  let hash = 0;
  for (let i = 0; i < password.length; i += 1) {
    hash = (hash << 5) - hash + password.charCodeAt(i);
    hash |= 0;
  }
  return `h_${Math.abs(hash).toString(16)}`;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getInitials(name) {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'ST';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function formatDate(dateStr) {
  if (!dateStr) return 'Not provided';
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return dateStr;
  return date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  });
}

function calculateStudentCompletion(data) {
  const checks = [
    Boolean(String(data.fullName || '').trim()),
    Boolean(String(data.dob || '').trim()),
    Boolean(String(data.gender || '').trim()),
    Boolean(String(data.photoDataUrl || '').trim()),
    Boolean(String(data.email || '').trim()),
    Boolean(String(data.mobile || '').trim()),
    Boolean(String(data.address || '').trim()),
    Boolean(String(data.city || '').trim()),
    Boolean(String(data.state || '').trim()),
    Boolean(String(data.registerNumber || '').trim()),
    Boolean(String(data.collegeName || '').trim()),
    Boolean(String(data.department || '').trim()),
    Boolean(String(data.yearOfStudy || '').trim()),
    data.cgpa !== '' && data.cgpa !== null && data.cgpa !== undefined,
    Array.isArray(data.skills) && data.skills.some((s) => String(s).trim().length > 0),
    Boolean(String(data.username || '').trim())
  ];
  const completed = checks.filter(Boolean).length;
  return Math.round((completed / checks.length) * 100);
}

/* ==========================================================================
   2. UI Feedback: Toast & Confirmation Modal & Mobile Sidebar
   ========================================================================== */
function showToast(message, variant = 'success') {
  const region = document.getElementById('toast-region');
  if (!region) return;

  const toast = document.createElement('div');
  toast.className = `toast is-${variant}`;
  toast.setAttribute('role', 'status');
  toast.innerHTML = `
    <span>${escapeHtml(message)}</span>
    <button type="button" class="toast-close" aria-label="Dismiss notification">&times;</button>
  `;

  const closeBtn = toast.querySelector('.toast-close');
  const removeToast = () => {
    if (toast.parentNode) {
      toast.parentNode.removeChild(toast);
    }
  };

  closeBtn?.addEventListener('click', removeToast);
  region.appendChild(toast);
  window.setTimeout(removeToast, 4200);
}

let activeModalResolve = null;

function openConfirmModal({ title, message, confirmLabel = 'Delete Record' }) {
  const modal = document.getElementById('confirm-modal');
  const titleEl = document.getElementById('confirm-modal-title');
  const msgEl = document.getElementById('confirm-modal-message');
  const confirmBtn = document.getElementById('confirm-modal-confirm');
  const cancelBtn = document.getElementById('confirm-modal-cancel');

  if (!modal || !titleEl || !msgEl || !confirmBtn || !cancelBtn) {
    return Promise.resolve(false);
  }

  titleEl.textContent = title;
  msgEl.textContent = message;
  confirmBtn.textContent = confirmLabel;
  modal.hidden = false;
  cancelBtn.focus();

  return new Promise((resolve) => {
    activeModalResolve = resolve;
  });
}

function closeConfirmModal(result) {
  const modal = document.getElementById('confirm-modal');
  if (modal) modal.hidden = true;
  if (activeModalResolve) {
    const resolve = activeModalResolve;
    activeModalResolve = null;
    resolve(result);
  }
}

function initModalEvents() {
  document.getElementById('confirm-modal-close')?.addEventListener('click', () => closeConfirmModal(false));
  document.getElementById('confirm-modal-cancel')?.addEventListener('click', () => closeConfirmModal(false));
  document.getElementById('confirm-modal-confirm')?.addEventListener('click', () => closeConfirmModal(true));
  document.getElementById('confirm-modal')?.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeConfirmModal(false);
  });
  document.addEventListener('keydown', (e) => {
    const modal = document.getElementById('confirm-modal');
    if (e.key === 'Escape' && modal && !modal.hidden) {
      closeConfirmModal(false);
    }
  });
}

function toggleSidebar(forceOpen) {
  const sidebar = document.getElementById('app-sidebar');
  const backdrop = document.getElementById('sidebar-backdrop');
  const openBtn = document.getElementById('sidebar-open-btn');
  if (!sidebar || !backdrop) return;

  const isOpen = typeof forceOpen === 'boolean' ? forceOpen : !sidebar.classList.contains('is-open');
  sidebar.classList.toggle('is-open', isOpen);
  backdrop.classList.toggle('is-visible', isOpen);
  openBtn?.setAttribute('aria-expanded', String(isOpen));
}

function initSidebarEvents() {
  document.getElementById('sidebar-open-btn')?.addEventListener('click', () => toggleSidebar(true));
  document.getElementById('sidebar-close-btn')?.addEventListener('click', () => toggleSidebar(false));
  document.getElementById('sidebar-backdrop')?.addEventListener('click', () => toggleSidebar(false));
}

function updateSidebarCount() {
  const countEl = document.getElementById('sidebar-student-count');
  if (countEl) {
    countEl.textContent = String(loadStudents().length);
  }
}

/* ==========================================================================
   3. Client-Side Hash Router
   ========================================================================== */
function parseHashRoute() {
  const rawHash = window.location.hash.replace(/^#/, '') || 'dashboard';
  const [pathPart, queryPart] = rawHash.split('?');
  const route = ['dashboard', 'register', 'directory', 'profile', 'success'].includes(pathPart)
    ? pathPart
    : 'dashboard';
  const params = new URLSearchParams(queryPart || '');
  return { route, params };
}

function navigateTo(hash) {
  const normalized = hash.startsWith('#') ? hash : `#${hash}`;
  if (window.location.hash === normalized) {
    renderCurrentRoute();
  } else {
    window.location.hash = normalized;
  }
}

function updateNavigationChrome(route, titleOverride) {
  const titles = {
    dashboard: 'Dashboard',
    register: 'Student Registration',
    directory: 'Student Directory',
    profile: 'Student Profile',
    success: 'Registration Confirmed'
  };

  const titleEl = document.getElementById('topbar-page-title');
  if (titleEl) {
    titleEl.textContent = titleOverride || titles[route] || 'Dashboard';
  }

  document.querySelectorAll('.nav-link[data-nav]').forEach((link) => {
    const target = link.getAttribute('data-nav');
    const isActive = target === route || (route === 'success' && target === 'register');
    link.classList.toggle('is-active', isActive);
    if (isActive) {
      link.setAttribute('aria-current', 'page');
    } else {
      link.removeAttribute('aria-current');
    }
  });

  // Hide topbar "Register Student" button when already on registration form
  const topbarBtn = document.getElementById('topbar-register-btn');
  if (topbarBtn) {
    topbarBtn.style.display = route === 'register' ? 'none' : '';
  }
}

function renderCurrentRoute() {
  toggleSidebar(false);
  updateSidebarCount();

  const { route, params } = parseHashRoute();
  const main = document.getElementById('app-main');
  if (!main) return;

  if (route === 'dashboard') {
    updateNavigationChrome('dashboard');
    renderDashboardView(main);
  } else if (route === 'register') {
    const editId = params.get('edit');
    updateNavigationChrome('register', editId ? 'Edit Student Record' : 'Student Registration');
    renderRegistrationView(main, editId);
  } else if (route === 'directory') {
    updateNavigationChrome('directory');
    renderDirectoryView(main);
  } else if (route === 'profile') {
    updateNavigationChrome('profile');
    renderProfileView(main, params.get('id'));
  } else if (route === 'success') {
    updateNavigationChrome('success');
    renderSuccessView(main, params.get('id'), params.get('mode') || 'created');
  }

  window.scrollTo({ top: 0, behavior: 'auto' });
}

/* ==========================================================================
   4. View: Home / Dashboard
   ========================================================================== */
function renderAvatarMarkup(student, sizeClass = '') {
  if (student.photoDataUrl) {
    return `<div class="avatar ${sizeClass}"><img src="${escapeHtml(student.photoDataUrl)}" alt="${escapeHtml(student.fullName)} profile photo" /></div>`;
  }
  return `<div class="avatar ${sizeClass}" aria-hidden="true">${escapeHtml(getInitials(student.fullName))}</div>`;
}

function renderDashboardView(container) {
  const students = loadStudents();
  const totalCount = students.length;
  const avgCompletion = totalCount > 0
    ? Math.round(students.reduce((acc, s) => acc + (s.completion || calculateStudentCompletion(s)), 0) / totalCount)
    : 0;

  const recentStudents = [...students]
    .sort((a, b) => new Date(b.updatedAt || b.createdAt).getTime() - new Date(a.updatedAt || a.createdAt).getTime())
    .slice(0, 5);

  const accountStatusLabel = totalCount > 0 ? 'Active' : 'Awaiting Setup';
  const accountStatusMeta = totalCount > 0
    ? `${totalCount} verified student ${totalCount === 1 ? 'account' : 'accounts'}`
    : 'Register a student to activate an account';

  container.innerHTML = `
    <section class="view-panel" aria-labelledby="dashboard-hero-heading">
      <div class="hero-banner">
        <div class="hero-copy">
          <div class="hero-brand-row">
            <span class="hero-crest">
              <img src="/assets/aistudio/image_7c756413.png" alt="Agni College of Technology crest" />
            </span>
            <p class="hero-kicker">Agni College of Technology &middot; Smart Student Portal</p>
          </div>
          <h2 id="dashboard-hero-heading" class="hero-heading">Registration &amp; Profile Management System</h2>
          <p class="hero-desc">
            Centralize student onboarding, validate academic records in real time, and manage verified student profiles from one clean workspace.
          </p>
        </div>
        <div class="hero-actions">
          <a href="#register" class="btn btn-white btn-lg">Register New Student</a>
          ${totalCount > 0 ? '<a href="#directory" class="btn btn-royal btn-lg">Open Directory</a>' : ''}
        </div>
      </div>

      <div class="metrics-grid" aria-label="Portal overview statistics">
        <article class="surface-card metric-card">
          <span class="metric-label">Total Registrations</span>
          <div class="metric-value-row">
            <strong class="metric-value tabular-nums">${totalCount}</strong>
          </div>
          <p class="metric-meta">${totalCount === 0 ? 'No students registered yet' : 'Stored persistently in browser'}</p>
        </article>

        <article class="surface-card metric-card">
          <span class="metric-label">Profile Completion</span>
          <div class="metric-value-row">
            <strong class="metric-value tabular-nums">${avgCompletion}%</strong>
          </div>
          <div class="progress-track" role="progressbar" aria-valuenow="${avgCompletion}" aria-valuemin="0" aria-valuemax="100" aria-label="Average profile completion">
            <div class="progress-fill" style="width: ${avgCompletion}%"></div>
          </div>
          <p class="metric-meta">${totalCount === 0 ? 'Updates as student records are completed' : 'Average across registered profiles'}</p>
        </article>

        <article class="surface-card metric-card">
          <span class="metric-label">Account Status</span>
          <div class="metric-value-row">
            <strong class="metric-value">${escapeHtml(accountStatusLabel)}</strong>
            <span class="status-text ${totalCount > 0 ? 'is-active' : 'is-idle'}">
              ${totalCount > 0 ? 'Verified' : 'Idle'}
            </span>
          </div>
          <p class="metric-meta">${escapeHtml(accountStatusMeta)}</p>
        </article>
      </div>

      <section class="surface-card recent-panel" aria-labelledby="recent-registrations-title">
        <div class="recent-panel-header">
          <div>
            <h3 id="recent-registrations-title" class="section-title">Recent Student Registrations</h3>
            <p class="section-subtitle">Latest enrolled profiles and academic summaries</p>
          </div>
          ${totalCount > 0 ? '<a href="#directory" class="btn btn-secondary btn-sm">View All Students</a>' : ''}
        </div>

        ${
          recentStudents.length === 0
            ? `
          <div class="empty-state">
            <div class="empty-icon" aria-hidden="true">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                <circle cx="9" cy="7" r="4" />
                <line x1="19" y1="8" x2="19" y2="14" />
                <line x1="22" y1="11" x2="16" y2="11" />
              </svg>
            </div>
            <h4 class="empty-title">No Student Registrations Found</h4>
            <p class="empty-desc">
              Your portal directory is currently empty. Register your first student to populate recent activity, completion tracking, and searchable profiles.
            </p>
            <a href="#register" class="btn btn-primary">Register First Student</a>
          </div>
        `
            : `
          <div class="recent-list">
            ${recentStudents
              .map(
                (student) => `
              <div class="recent-row">
                <div class="student-identity">
                  ${renderAvatarMarkup(student)}
                  <div class="identity-text">
                    <div class="identity-name">${escapeHtml(student.fullName)}</div>
                    <div class="identity-meta">
                      <span class="mono">${escapeHtml(student.registerNumber)}</span>
                      <span aria-hidden="true"> &middot; </span>
                      <span>${escapeHtml(student.department)}</span>
                      <span aria-hidden="true"> &middot; </span>
                      <span>${escapeHtml(student.yearOfStudy)}</span>
                    </div>
                  </div>
                </div>
                <div class="recent-row-right">
                  <div class="recent-stat">
                    <div class="recent-stat-value tabular-nums">${Number(student.cgpa).toFixed(2)}</div>
                    <div class="recent-stat-label">CGPA</div>
                  </div>
                  <div class="recent-stat">
                    <div class="recent-stat-value tabular-nums">${student.completion || calculateStudentCompletion(student)}%</div>
                    <div class="recent-stat-label">Completion</div>
                  </div>
                  <a href="#profile?id=${encodeURIComponent(student.id)}" class="btn btn-secondary btn-sm">View Profile</a>
                </div>
              </div>
            `
              )
              .join('')}
          </div>
        `
        }
      </section>
    </section>
  `;
}

/* ==========================================================================
   5. View: Student Registration & Validation Engine
   ========================================================================== */
function evaluatePasswordStrength(password) {
  if (!password) {
    return { level: 'none', label: 'Not entered', hint: 'Minimum 8 characters required' };
  }

  let score = 0;
  if (password.length >= 8) score += 1;
  if (password.length >= 12) score += 1;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score += 1;
  if (/\d/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password)) score += 1;

  if (password.length < 8 || score <= 2) {
    return {
      level: 'weak',
      label: 'Weak',
      hint: 'Add uppercase, numbers, and symbols (8+ chars)'
    };
  }
  if (score <= 3) {
    return {
      level: 'medium',
      label: 'Medium',
      hint: 'Good — add a special character or length for Strong'
    };
  }
  return {
    level: 'strong',
    label: 'Strong',
    hint: 'Strong password meets all security criteria'
  };
}

function resizeImageFile(file) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith('image/')) {
      reject(new Error('Please select a valid image file (PNG, JPG, WebP).'));
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      reject(new Error('Image must be smaller than 5 MB.'));
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 256;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = () => reject(new Error('Unable to process selected image.'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsDataURL(file);
  });
}

function renderRegistrationView(container, editId) {
  const existing = editId ? getStudentById(editId) : null;
  if (editId && !existing) {
    showToast('Student record not found. Switched to new registration.', 'error');
  }

  const isEdit = Boolean(existing);
  let photoDataUrl = existing?.photoDataUrl || '';
  const initialSkills = existing?.skills?.length ? [...existing.skills] : [''];
  const touchedFields = new Set();

  container.innerHTML = `
    <section class="view-panel" aria-labelledby="reg-heading">
      ${
        isEdit
          ? `
        <div class="edit-banner">
          <span class="edit-banner-text">
            Editing student profile: <strong>${escapeHtml(existing.fullName)}</strong> (<span class="mono">${escapeHtml(existing.registerNumber)}</span>)
          </span>
          <a href="#directory" class="btn btn-secondary btn-sm">Cancel Edit</a>
        </div>
      `
          : ''
      }

      <div class="section-header">
        <div>
          <h2 id="reg-heading" class="section-title">${isEdit ? 'Update Student Profile' : 'Student Registration Form'}</h2>
          <p class="section-subtitle">Complete all required fields. Validation and profile completion update live as you type.</p>
        </div>
      </div>

      <div class="form-layout">
        <form id="student-reg-form" class="form-main" novalidate>
          <!-- Section 1: Personal Information -->
          <section class="surface-card form-section-card" aria-labelledby="sec-personal">
            <div class="form-section-head">
              <h3 id="sec-personal" class="form-section-title">01. Personal Information</h3>
              <span class="form-section-step">Identity &amp; Photo</span>
            </div>
            <div class="form-grid">
              <div class="form-field field-full">
                <label class="field-label" for="fullName">
                  <span>Full Name <span class="required-mark" aria-hidden="true">*</span></span>
                </label>
                <input type="text" id="fullName" name="fullName" class="input-control" placeholder="e.g., Aarav Sharma" value="${escapeHtml(existing?.fullName || '')}" autocomplete="name" required />
                <div class="field-feedback" id="feedback-fullName"></div>
              </div>

              <div class="form-field">
                <label class="field-label" for="dob">
                  <span>Date of Birth <span class="required-mark" aria-hidden="true">*</span></span>
                </label>
                <input type="date" id="dob" name="dob" class="input-control" value="${escapeHtml(existing?.dob || '')}" required />
                <div class="field-feedback" id="feedback-dob"></div>
              </div>

              <div class="form-field">
                <label class="field-label" for="gender">
                  <span>Gender <span class="required-mark" aria-hidden="true">*</span></span>
                </label>
                <select id="gender" name="gender" class="input-control" required>
                  <option value="">Select gender</option>
                  ${GENDERS.map((g) => `<option value="${escapeHtml(g)}" ${existing?.gender === g ? 'selected' : ''}>${escapeHtml(g)}</option>`).join('')}
                </select>
                <div class="field-feedback" id="feedback-gender"></div>
              </div>

              <div class="form-field field-full">
                <span class="field-label">
                  <span>Profile Photo</span>
                  <span class="optional-note">Optional (JPG, PNG, WebP)</span>
                </span>
                <div class="photo-upload-row">
                  <div class="photo-preview-box" id="photo-preview-box">
                    ${
                      photoDataUrl
                        ? `<img src="${escapeHtml(photoDataUrl)}" alt="Selected student photo" />`
                        : `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`
                    }
                  </div>
                  <div class="photo-upload-controls">
                    <div class="photo-upload-actions">
                      <label for="profilePhoto" class="btn btn-secondary btn-sm" tabindex="0">Upload Photo</label>
                      <input type="file" id="profilePhoto" accept="image/*" class="sr-file-input" />
                      <button type="button" id="remove-photo-btn" class="btn btn-ghost btn-sm" ${photoDataUrl ? '' : 'hidden'}>Remove Photo</button>
                    </div>
                    <div class="field-feedback is-hint" id="feedback-profilePhoto">Recommended square photo under 5 MB.</div>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <!-- Section 2: Contact Information -->
          <section class="surface-card form-section-card" aria-labelledby="sec-contact">
            <div class="form-section-head">
              <h3 id="sec-contact" class="form-section-title">02. Contact Information</h3>
              <span class="form-section-step">Reachability &amp; Residence</span>
            </div>
            <div class="form-grid">
              <div class="form-field">
                <label class="field-label" for="email">
                  <span>Email Address <span class="required-mark" aria-hidden="true">*</span></span>
                </label>
                <input type="email" id="email" name="email" class="input-control" placeholder="student@university.edu" value="${escapeHtml(existing?.email || '')}" autocomplete="email" required />
                <div class="field-feedback" id="feedback-email"></div>
              </div>

              <div class="form-field">
                <label class="field-label" for="mobile">
                  <span>Mobile Number <span class="required-mark" aria-hidden="true">*</span></span>
                  <span class="optional-note">10 digits</span>
                </label>
                <input type="tel" id="mobile" name="mobile" class="input-control mono" placeholder="9876543210" maxlength="10" inputmode="numeric" value="${escapeHtml(existing?.mobile || '')}" required />
                <div class="field-feedback" id="feedback-mobile"></div>
              </div>

              <div class="form-field field-full">
                <label class="field-label" for="address">
                  <span>Address <span class="required-mark" aria-hidden="true">*</span></span>
                </label>
                <textarea id="address" name="address" class="input-control" placeholder="House / Street / Locality" required>${escapeHtml(existing?.address || '')}</textarea>
                <div class="field-feedback" id="feedback-address"></div>
              </div>

              <div class="form-field">
                <label class="field-label" for="city">
                  <span>City <span class="required-mark" aria-hidden="true">*</span></span>
                </label>
                <input type="text" id="city" name="city" class="input-control" placeholder="e.g., Bengaluru" value="${escapeHtml(existing?.city || '')}" required />
                <div class="field-feedback" id="feedback-city"></div>
              </div>

              <div class="form-field">
                <label class="field-label" for="state">
                  <span>State <span class="required-mark" aria-hidden="true">*</span></span>
                </label>
                <input type="text" id="state" name="state" class="input-control" placeholder="e.g., Karnataka" value="${escapeHtml(existing?.state || '')}" required />
                <div class="field-feedback" id="feedback-state"></div>
              </div>
            </div>
          </section>

          <!-- Section 3: Academic Information -->
          <section class="surface-card form-section-card" aria-labelledby="sec-academic">
            <div class="form-section-head">
              <h3 id="sec-academic" class="form-section-title">03. Academic Information</h3>
              <span class="form-section-step">Enrollment &amp; Performance</span>
            </div>
            <div class="form-grid">
              <div class="form-field">
                <label class="field-label" for="registerNumber">
                  <span>Register Number <span class="required-mark" aria-hidden="true">*</span></span>
                </label>
                <input type="text" id="registerNumber" name="registerNumber" class="input-control mono" placeholder="e.g., 23CS1042" value="${escapeHtml(existing?.registerNumber || '')}" required />
                <div class="field-feedback" id="feedback-registerNumber"></div>
              </div>

              <div class="form-field">
                <label class="field-label" for="collegeName">
                  <span>College Name <span class="required-mark" aria-hidden="true">*</span></span>
                </label>
                <input type="text" id="collegeName" name="collegeName" class="input-control" placeholder="e.g., Agni College of Technology" value="${escapeHtml(existing?.collegeName || '')}" required />
                <div class="field-feedback" id="feedback-collegeName"></div>
              </div>

              <div class="form-field">
                <label class="field-label" for="department">
                  <span>Department <span class="required-mark" aria-hidden="true">*</span></span>
                </label>
                <select id="department" name="department" class="input-control" required>
                  <option value="">Select department</option>
                  ${DEPARTMENTS.map((dept) => `<option value="${escapeHtml(dept)}" ${existing?.department === dept ? 'selected' : ''}>${escapeHtml(dept)}</option>`).join('')}
                </select>
                <div class="field-feedback" id="feedback-department"></div>
              </div>

              <div class="form-field">
                <label class="field-label" for="yearOfStudy">
                  <span>Current Year of Study <span class="required-mark" aria-hidden="true">*</span></span>
                </label>
                <select id="yearOfStudy" name="yearOfStudy" class="input-control" required>
                  <option value="">Select year</option>
                  ${YEARS_OF_STUDY.map((yr) => `<option value="${escapeHtml(yr)}" ${existing?.yearOfStudy === yr ? 'selected' : ''}>${escapeHtml(yr)}</option>`).join('')}
                </select>
                <div class="field-feedback" id="feedback-yearOfStudy"></div>
              </div>

              <div class="form-field">
                <label class="field-label" for="cgpa">
                  <span>CGPA <span class="required-mark" aria-hidden="true">*</span></span>
                  <span class="optional-note">Scale 0.00 – 10.00</span>
                </label>
                <input type="number" id="cgpa" name="cgpa" class="input-control mono" placeholder="e.g., 8.85" min="0" max="10" step="0.01" value="${existing ? escapeHtml(existing.cgpa) : ''}" required />
                <div class="field-feedback" id="feedback-cgpa"></div>
              </div>
            </div>
          </section>

          <!-- Section 4: Skills & Interests -->
          <section class="surface-card form-section-card" aria-labelledby="sec-skills">
            <div class="form-section-head">
              <h3 id="sec-skills" class="form-section-title">04. Skills &amp; Interests</h3>
              <span class="form-section-step">Dynamic Skill Entries</span>
            </div>
            <div class="skills-header-row">
              <label class="field-label" for="skill-input-0">
                <span>Technical &amp; Academic Skills <span class="required-mark" aria-hidden="true">*</span></span>
              </label>
              <button type="button" id="add-skill-btn" class="btn btn-secondary btn-sm">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
                <span>Add Skill</span>
              </button>
            </div>
            <div id="skills-rows" class="skills-rows"></div>
            <div class="field-feedback" id="feedback-skills"></div>
          </section>

          <!-- Section 5: Account Security -->
          <section class="surface-card form-section-card" aria-labelledby="sec-security">
            <div class="form-section-head">
              <h3 id="sec-security" class="form-section-title">05. Account Security</h3>
              <span class="form-section-step">Portal Credentials</span>
            </div>
            <div class="form-grid">
              <div class="form-field field-full">
                <label class="field-label" for="username">
                  <span>Username <span class="required-mark" aria-hidden="true">*</span></span>
                </label>
                <input type="text" id="username" name="username" class="input-control" placeholder="e.g., aarav.sharma" value="${escapeHtml(existing?.username || '')}" autocomplete="username" required />
                <div class="field-feedback" id="feedback-username"></div>
              </div>

              <div class="form-field">
                <label class="field-label" for="password">
                  <span>Password ${isEdit ? '' : '<span class="required-mark" aria-hidden="true">*</span>'}</span>
                  <span class="optional-note">${isEdit ? 'Leave blank to keep existing' : 'Min 8 characters'}</span>
                </label>
                <div class="password-input-wrap">
                  <input type="password" id="password" name="password" class="input-control" placeholder="${isEdit ? 'Enter new password (optional)' : 'Enter strong password'}" autocomplete="new-password" ${isEdit ? '' : 'required'} />
                  <button type="button" class="password-toggle-btn" data-toggle-password="password" aria-label="Show password">Show</button>
                </div>
                <div id="password-strength-meter" class="strength-meter" aria-live="polite">
                  <div class="strength-bars" aria-hidden="true">
                    <span class="strength-bar"></span>
                    <span class="strength-bar"></span>
                    <span class="strength-bar"></span>
                  </div>
                  <div class="strength-label-row">
                    <span class="strength-text" id="strength-text">Strength: Not entered</span>
                    <span class="strength-hint" id="strength-hint">Min 8 chars</span>
                  </div>
                </div>
                <div class="field-feedback" id="feedback-password"></div>
              </div>

              <div class="form-field">
                <label class="field-label" for="confirmPassword">
                  <span>Confirm Password ${isEdit ? '' : '<span class="required-mark" aria-hidden="true">*</span>'}</span>
                </label>
                <div class="password-input-wrap">
                  <input type="password" id="confirmPassword" name="confirmPassword" class="input-control" placeholder="Re-enter password" autocomplete="new-password" ${isEdit ? '' : 'required'} />
                  <button type="button" class="password-toggle-btn" data-toggle-password="confirmPassword" aria-label="Show confirm password">Show</button>
                </div>
                <div class="field-feedback" id="feedback-confirmPassword"></div>
              </div>
            </div>
          </section>

          <div class="surface-card form-submit-bar">
            <button type="button" id="reset-form-btn" class="btn btn-secondary">${isEdit ? 'Cancel Changes' : 'Reset Form'}</button>
            <button type="submit" class="btn btn-primary btn-lg">
              ${isEdit ? 'Save Profile Changes' : 'Complete Registration'}
            </button>
          </div>
        </form>

        <!-- Sticky Live Completion & Student Details Summary -->
        <aside class="form-sidebar" aria-label="Live registration progress">
          <div class="surface-card completion-card">
            <div class="completion-header">
              <h3 class="form-section-title">Profile Completion</h3>
              <strong id="live-completion-percent" class="completion-percent tabular-nums">0%</strong>
            </div>
            <div class="progress-track" role="progressbar" id="live-completion-progressbar" aria-valuenow="0" aria-valuemin="0" aria-valuemax="100">
              <div class="progress-fill" id="live-completion-fill" style="width: 0%"></div>
            </div>
            <div class="checklist-items" id="live-section-checklist"></div>
          </div>

          <div class="surface-card live-preview-card">
            <h3 class="form-section-title">Live Student Preview</h3>
            <dl class="preview-dl" id="live-student-preview"></dl>
          </div>
        </aside>
      </div>
    </section>
  `;

  const form = document.getElementById('student-reg-form');
  const skillsContainer = document.getElementById('skills-rows');
  const addSkillBtn = document.getElementById('add-skill-btn');
  const photoInput = document.getElementById('profilePhoto');
  const removePhotoBtn = document.getElementById('remove-photo-btn');
  const photoPreviewBox = document.getElementById('photo-preview-box');
  const photoFeedback = document.getElementById('feedback-profilePhoto');

  function getFieldEl(name) {
    return form?.querySelector(`[name="${name}"]`);
  }

  function getSkillValues() {
    if (!skillsContainer) return [];
    return Array.from(skillsContainer.querySelectorAll('input[data-skill-input]')).map((input) => input.value);
  }

  function renderSkillRows(values) {
    if (!skillsContainer) return;
    skillsContainer.innerHTML = values
      .map(
        (val, idx) => `
      <div class="skill-input-row" data-skill-row="${idx}">
        <input
          type="text"
          id="skill-input-${idx}"
          data-skill-input="true"
          class="input-control"
          placeholder="e.g., JavaScript, Python, Data Structures"
          value="${escapeHtml(val)}"
          aria-label="Skill ${idx + 1}"
        />
        <button
          type="button"
          class="btn btn-danger-outline btn-sm"
          data-remove-skill="${idx}"
          ${values.length <= 1 ? 'aria-label="Clear skill"' : `aria-label="Remove skill ${idx + 1}"`}
        >
          ${values.length <= 1 ? 'Clear' : 'Remove'}
        </button>
      </div>
    `
      )
      .join('');
  }

  renderSkillRows(initialSkills);

  skillsContainer?.addEventListener('click', (e) => {
    const target = e.target.closest('[data-remove-skill]');
    if (!target) return;
    const idx = Number(target.getAttribute('data-remove-skill'));
    const current = getSkillValues();
    if (current.length <= 1) {
      current[0] = '';
      renderSkillRows(current);
    } else {
      current.splice(idx, 1);
      renderSkillRows(current);
    }
    touchedFields.add('skills');
    validateSkillsField(true);
    updateLiveSidebar();
  });

  skillsContainer?.addEventListener('input', () => {
    touchedFields.add('skills');
    validateSkillsField(true);
    updateLiveSidebar();
  });

  addSkillBtn?.addEventListener('click', () => {
    const current = getSkillValues();
    current.push('');
    renderSkillRows(current);
    const newInput = skillsContainer?.querySelector(`#skill-input-${current.length - 1}`);
    newInput?.focus();
    updateLiveSidebar();
  });

  // Photo upload & removal
  const photoUploadLabel = form?.querySelector('label[for="profilePhoto"]');
  photoUploadLabel?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      photoInput?.click();
    }
  });

  photoInput?.addEventListener('change', async (e) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;
    try {
      const resized = await resizeImageFile(file);
      photoDataUrl = resized;
      if (photoPreviewBox) {
        photoPreviewBox.innerHTML = `<img src="${escapeHtml(photoDataUrl)}" alt="Selected student photo" />`;
      }
      if (removePhotoBtn) removePhotoBtn.hidden = false;
      if (photoFeedback) {
        photoFeedback.className = 'field-feedback is-success';
        photoFeedback.textContent = 'Profile photo attached.';
      }
      updateLiveSidebar();
    } catch (err) {
      if (photoFeedback) {
        photoFeedback.className = 'field-feedback is-error';
        photoFeedback.textContent = err instanceof Error ? err.message : 'Unable to upload photo.';
      }
      input.value = '';
    }
  });

  removePhotoBtn?.addEventListener('click', () => {
    photoDataUrl = '';
    if (photoInput) photoInput.value = '';
    if (photoPreviewBox) {
      photoPreviewBox.innerHTML = `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`;
    }
    removePhotoBtn.hidden = true;
    if (photoFeedback) {
      photoFeedback.className = 'field-feedback is-hint';
      photoFeedback.textContent = 'Recommended square photo under 5 MB.';
    }
    updateLiveSidebar();
  });

  // Show / Hide Password buttons
  form?.querySelectorAll('[data-toggle-password]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const fieldId = btn.getAttribute('data-toggle-password');
      const input = fieldId ? document.getElementById(fieldId) : null;
      if (!input) return;
      const showing = input.getAttribute('type') === 'text';
      input.setAttribute('type', showing ? 'password' : 'text');
      btn.textContent = showing ? 'Show' : 'Hide';
      btn.setAttribute('aria-label', showing ? 'Show password' : 'Hide password');
    });
  });

  function setFieldStatus(name, isValid, message, showSuccess = true) {
    const input = getFieldEl(name);
    const feedback = document.getElementById(`feedback-${name}`);
    if (input) {
      input.classList.toggle('is-invalid', !isValid);
      input.classList.toggle('is-valid', isValid && showSuccess && String(input.value).trim() !== '');
      input.setAttribute('aria-invalid', String(!isValid));
    }
    if (feedback) {
      if (!isValid) {
        feedback.className = 'field-feedback is-error';
        feedback.setAttribute('role', 'alert');
        feedback.textContent = message;
      } else if (showSuccess && message) {
        feedback.className = 'field-feedback is-success';
        feedback.removeAttribute('role');
        feedback.textContent = message;
      } else {
        feedback.className = 'field-feedback';
        feedback.removeAttribute('role');
        feedback.textContent = '';
      }
    }
    return isValid;
  }

  function validateSkillsField(forceDisplay = false) {
    const skills = getSkillValues().map((s) => s.trim()).filter(Boolean);
    const feedback = document.getElementById('feedback-skills');
    const valid = skills.length > 0;
    if (!forceDisplay && !touchedFields.has('skills')) return valid;

    if (feedback) {
      if (!valid) {
        feedback.className = 'field-feedback is-error';
        feedback.setAttribute('role', 'alert');
        feedback.textContent = 'Add at least one skill (e.g., JavaScript, Research, Design).';
      } else {
        feedback.className = 'field-feedback is-success';
        feedback.removeAttribute('role');
        feedback.textContent = `${skills.length} ${skills.length === 1 ? 'skill' : 'skills'} added.`;
      }
    }
    return valid;
  }

  function validateSingleField(name, forceDisplay = false) {
    const input = getFieldEl(name);
    if (!input) return true;
    const raw = input.value;
    const val = raw.trim();
    const shouldShow = forceDisplay || touchedFields.has(name);

    let valid = true;
    let errorMsg = '';
    let successMsg = '';

    if (name === 'fullName') {
      if (!val) {
        valid = false;
        errorMsg = 'Full name is required.';
      } else if (val.length < 2) {
        valid = false;
        errorMsg = 'Full name must be at least 2 characters.';
      } else {
        successMsg = 'Looks good.';
      }
    } else if (name === 'dob') {
      if (!val) {
        valid = false;
        errorMsg = 'Date of birth is required.';
      } else {
        const dobDate = new Date(val);
        const today = new Date();
        const ageYears = (today.getTime() - dobDate.getTime()) / (365.25 * 24 * 60 * 60 * 1000);
        if (Number.isNaN(dobDate.getTime()) || dobDate > today) {
          valid = false;
          errorMsg = 'Enter a valid past date of birth.';
        } else if (ageYears < 13 || ageYears > 95) {
          valid = false;
          errorMsg = 'Student age must be between 13 and 95 years.';
        } else {
          successMsg = 'Valid date of birth.';
        }
      }
    } else if (name === 'gender') {
      if (!val) {
        valid = false;
        errorMsg = 'Please select a gender option.';
      } else {
        successMsg = 'Selected.';
      }
    } else if (name === 'email') {
      const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
      if (!val) {
        valid = false;
        errorMsg = 'Email address is required.';
      } else if (!emailRegex.test(val)) {
        valid = false;
        errorMsg = 'Enter a valid email address (e.g., name@domain.com).';
      } else {
        successMsg = 'Valid email format.';
      }
    } else if (name === 'mobile') {
      const digitsOnly = val.replace(/\s+/g, '');
      if (!digitsOnly) {
        valid = false;
        errorMsg = 'Mobile number is required.';
      } else if (!/^\d{10}$/.test(digitsOnly)) {
        valid = false;
        errorMsg = 'Enter an exact 10-digit mobile number.';
      } else {
        successMsg = 'Valid 10-digit number.';
      }
    } else if (name === 'address') {
      if (!val) {
        valid = false;
        errorMsg = 'Residential address is required.';
      } else if (val.length < 5) {
        valid = false;
        errorMsg = 'Please enter a complete street or locality address.';
      } else {
        successMsg = 'Address recorded.';
      }
    } else if (name === 'city') {
      if (!val) {
        valid = false;
        errorMsg = 'City is required.';
      } else {
        successMsg = 'Valid city.';
      }
    } else if (name === 'state') {
      if (!val) {
        valid = false;
        errorMsg = 'State is required.';
      } else {
        successMsg = 'Valid state.';
      }
    } else if (name === 'registerNumber') {
      const normalized = val.toUpperCase();
      if (!val) {
        valid = false;
        errorMsg = 'Register number is required.';
      } else if (!/^[A-Za-z0-9-]{3,24}$/.test(val)) {
        valid = false;
        errorMsg = 'Use 3–24 alphanumeric characters (hyphens allowed).';
      } else {
        const duplicate = loadStudents().some(
          (s) => s.registerNumber.toUpperCase() === normalized && s.id !== existing?.id
        );
        if (duplicate) {
          valid = false;
          errorMsg = 'This register number is already registered.';
        } else {
          successMsg = 'Unique register number available.';
        }
      }
    } else if (name === 'collegeName') {
      if (!val) {
        valid = false;
        errorMsg = 'College name is required.';
      } else if (val.length < 3) {
        valid = false;
        errorMsg = 'Enter a valid college or university name.';
      } else {
        successMsg = 'Valid college name.';
      }
    } else if (name === 'department') {
      if (!val) {
        valid = false;
        errorMsg = 'Please select a department.';
      } else {
        successMsg = 'Department selected.';
      }
    } else if (name === 'yearOfStudy') {
      if (!val) {
        valid = false;
        errorMsg = 'Please select current year of study.';
      } else {
        successMsg = 'Selected.';
      }
    } else if (name === 'cgpa') {
      if (val === '') {
        valid = false;
        errorMsg = 'CGPA is required.';
      } else {
        const num = Number(val);
        if (Number.isNaN(num) || num < 0 || num > 10) {
          valid = false;
          errorMsg = 'CGPA must be a number between 0 and 10.';
        } else {
          successMsg = `Valid CGPA (${num.toFixed(2)} / 10).`;
        }
      }
    } else if (name === 'username') {
      if (!val) {
        valid = false;
        errorMsg = 'Username is required.';
      } else if (!/^[A-Za-z0-9._-]{4,24}$/.test(val)) {
        valid = false;
        errorMsg = 'Use 4–24 characters (letters, numbers, ., _, -).';
      } else {
        const duplicateUsername = loadStudents().some(
          (s) => s.username.toLowerCase() === val.toLowerCase() && s.id !== existing?.id
        );
        if (duplicateUsername) {
          valid = false;
          errorMsg = 'This username is already taken.';
        } else {
          successMsg = 'Username available.';
        }
      }
    } else if (name === 'password') {
      if (!isEdit && !raw) {
        valid = false;
        errorMsg = 'Password is required.';
      } else if (raw && raw.length < 8) {
        valid = false;
        errorMsg = 'Password must be at least 8 characters long.';
      } else if (raw) {
        successMsg = 'Password meets minimum length.';
      }
    } else if (name === 'confirmPassword') {
      const pw = getFieldEl('password')?.value || '';
      if (!isEdit && !raw) {
        valid = false;
        errorMsg = 'Please confirm your password.';
      } else if ((pw || raw) && raw !== pw) {
        valid = false;
        errorMsg = 'Passwords do not match.';
      } else if (raw && raw === pw) {
        successMsg = 'Passwords match.';
      }
    }

    if (shouldShow) {
      setFieldStatus(name, valid, valid ? successMsg : errorMsg, Boolean(successMsg));
    }
    return valid;
  }

  function updatePasswordMeter() {
    const pw = getFieldEl('password')?.value || '';
    const meter = document.getElementById('password-strength-meter');
    const textEl = document.getElementById('strength-text');
    const hintEl = document.getElementById('strength-hint');
    if (!meter || !textEl || !hintEl) return;

    const strength = evaluatePasswordStrength(pw);
    meter.classList.remove('is-weak', 'is-medium', 'is-strong');
    if (strength.level !== 'none') {
      meter.classList.add(`is-${strength.level}`);
    }
    textEl.textContent = `Strength: ${strength.label}`;
    hintEl.textContent = strength.hint;
  }

  function collectFormSnapshot() {
    return {
      fullName: getFieldEl('fullName')?.value || '',
      dob: getFieldEl('dob')?.value || '',
      gender: getFieldEl('gender')?.value || '',
      photoDataUrl,
      email: getFieldEl('email')?.value || '',
      mobile: getFieldEl('mobile')?.value || '',
      address: getFieldEl('address')?.value || '',
      city: getFieldEl('city')?.value || '',
      state: getFieldEl('state')?.value || '',
      registerNumber: getFieldEl('registerNumber')?.value || '',
      collegeName: getFieldEl('collegeName')?.value || '',
      department: getFieldEl('department')?.value || '',
      yearOfStudy: getFieldEl('yearOfStudy')?.value || '',
      cgpa: getFieldEl('cgpa')?.value || '',
      skills: getSkillValues().map((s) => s.trim()).filter(Boolean),
      username: getFieldEl('username')?.value || ''
    };
  }

  function updateLiveSidebar() {
    const snapshot = collectFormSnapshot();
    const completion = calculateStudentCompletion(snapshot);

    const percentEl = document.getElementById('live-completion-percent');
    const fillEl = document.getElementById('live-completion-fill');
    const barEl = document.getElementById('live-completion-progressbar');
    if (percentEl) percentEl.textContent = `${completion}%`;
    if (fillEl) fillEl.style.width = `${completion}%`;
    if (barEl) barEl.setAttribute('aria-valuenow', String(completion));

    const checklistEl = document.getElementById('live-section-checklist');
    if (checklistEl) {
      const sections = [
        {
          label: 'Personal Information',
          done: Boolean(snapshot.fullName.trim() && snapshot.dob && snapshot.gender)
        },
        {
          label: 'Contact Details',
          done: Boolean(snapshot.email.trim() && /^\d{10}$/.test(snapshot.mobile.trim()) && snapshot.address.trim() && snapshot.city.trim() && snapshot.state.trim())
        },
        {
          label: 'Academic Record',
          done: Boolean(snapshot.registerNumber.trim() && snapshot.collegeName.trim() && snapshot.department && snapshot.yearOfStudy && snapshot.cgpa !== '')
        },
        {
          label: 'Skills & Interests',
          done: snapshot.skills.length > 0
        },
        {
          label: 'Account Security',
          done: Boolean(snapshot.username.trim() && (isEdit || (getFieldEl('password')?.value.length >= 8 && getFieldEl('confirmPassword')?.value === getFieldEl('password')?.value)))
        }
      ];

      checklistEl.innerHTML = sections
        .map(
          (sec) => `
        <div class="checklist-item ${sec.done ? 'is-complete' : ''}">
          <span>${escapeHtml(sec.label)}</span>
          <span class="checklist-state">${sec.done ? 'Complete' : 'Pending'}</span>
        </div>
      `
        )
        .join('');
    }

    const previewEl = document.getElementById('live-student-preview');
    if (previewEl) {
      previewEl.innerHTML = `
        <div class="preview-dl-row">
          <dt>Student</dt>
          <dd>${escapeHtml(snapshot.fullName.trim() || 'Not entered')}</dd>
        </div>
        <div class="preview-dl-row">
          <dt>Register No.</dt>
          <dd class="mono">${escapeHtml(snapshot.registerNumber.trim().toUpperCase() || '—')}</dd>
        </div>
        <div class="preview-dl-row">
          <dt>Department</dt>
          <dd>${escapeHtml(snapshot.department || '—')}</dd>
        </div>
        <div class="preview-dl-row">
          <dt>Year &amp; CGPA</dt>
          <dd class="tabular-nums">${escapeHtml(snapshot.yearOfStudy || '—')}${snapshot.cgpa !== '' ? ` · ${Number(snapshot.cgpa).toFixed(2)}` : ''}</dd>
        </div>
        <div class="preview-dl-row">
          <dt>Skills</dt>
          <dd>${snapshot.skills.length > 0 ? escapeHtml(snapshot.skills.join(', ')) : 'None added'}</dd>
        </div>
      `;
    }
  }

  const fieldNames = [
    'fullName',
    'dob',
    'gender',
    'email',
    'mobile',
    'address',
    'city',
    'state',
    'registerNumber',
    'collegeName',
    'department',
    'yearOfStudy',
    'cgpa',
    'username',
    'password',
    'confirmPassword'
  ];

  fieldNames.forEach((name) => {
    const el = getFieldEl(name);
    if (!el) return;

    const handleChange = () => {
      touchedFields.add(name);
      if (name === 'mobile') {
        el.value = el.value.replace(/\D/g, '').slice(0, 10);
      }
      if (name === 'password') {
        updatePasswordMeter();
        if (touchedFields.has('confirmPassword') || getFieldEl('confirmPassword')?.value) {
          validateSingleField('confirmPassword', true);
        }
      }
      validateSingleField(name, true);
      updateLiveSidebar();
    };

    el.addEventListener('input', handleChange);
    el.addEventListener('change', handleChange);
    el.addEventListener('blur', () => {
      touchedFields.add(name);
      validateSingleField(name, true);
    });
  });

  document.getElementById('reset-form-btn')?.addEventListener('click', () => {
    if (isEdit) {
      navigateTo('#directory');
      return;
    }
    form?.reset();
    photoDataUrl = '';
    if (photoPreviewBox) {
      photoPreviewBox.innerHTML = `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`;
    }
    if (removePhotoBtn) removePhotoBtn.hidden = true;
    touchedFields.clear();
    renderSkillRows(['']);
    fieldNames.forEach((name) => setFieldStatus(name, true, '', false));
    const skillsFb = document.getElementById('feedback-skills');
    if (skillsFb) {
      skillsFb.className = 'field-feedback';
      skillsFb.textContent = '';
    }
    updatePasswordMeter();
    updateLiveSidebar();
    showToast('Registration form reset.', 'success');
  });

  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    fieldNames.forEach((name) => touchedFields.add(name));
    touchedFields.add('skills');

    let firstInvalidEl = null;
    let allValid = true;

    fieldNames.forEach((name) => {
      const ok = validateSingleField(name, true);
      if (!ok) {
        allValid = false;
        if (!firstInvalidEl) {
          firstInvalidEl = getFieldEl(name);
        }
      }
    });

    const skillsOk = validateSkillsField(true);
    if (!skillsOk) {
      allValid = false;
      if (!firstInvalidEl) {
        firstInvalidEl = skillsContainer?.querySelector('input[data-skill-input]');
      }
    }

    if (!allValid) {
      showToast('Please fix the highlighted validation errors before submitting.', 'error');
      firstInvalidEl?.focus();
      firstInvalidEl?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    const snapshot = collectFormSnapshot();
    const rawPassword = getFieldEl('password')?.value || '';
    const passwordHash = rawPassword
      ? await hashPassword(rawPassword)
      : existing?.passwordHash || '';

    const nowIso = new Date().toISOString();
    const record = {
      id: existing?.id || generateId(),
      fullName: snapshot.fullName.trim(),
      dob: snapshot.dob,
      gender: snapshot.gender,
      photoDataUrl: snapshot.photoDataUrl,
      email: snapshot.email.trim(),
      mobile: snapshot.mobile.trim(),
      address: snapshot.address.trim(),
      city: snapshot.city.trim(),
      state: snapshot.state.trim(),
      registerNumber: snapshot.registerNumber.trim().toUpperCase(),
      collegeName: snapshot.collegeName.trim(),
      department: snapshot.department,
      yearOfStudy: snapshot.yearOfStudy,
      cgpa: Number(snapshot.cgpa),
      skills: snapshot.skills,
      username: snapshot.username.trim(),
      passwordHash,
      completion: calculateStudentCompletion(snapshot),
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso
    };

    const students = loadStudents();
    if (isEdit) {
      const index = students.findIndex((s) => s.id === record.id);
      if (index !== -1) {
        students[index] = record;
      } else {
        students.push(record);
      }
      saveStudents(students);
      showToast(`Updated profile for ${record.fullName}.`, 'success');
      navigateTo(`#success?id=${encodeURIComponent(record.id)}&mode=updated`);
    } else {
      students.push(record);
      saveStudents(students);
      showToast(`Registered ${record.fullName} successfully.`, 'success');
      navigateTo(`#success?id=${encodeURIComponent(record.id)}&mode=created`);
    }
  });

  updatePasswordMeter();
  updateLiveSidebar();
}

/* ==========================================================================
   6. View: Student Directory (Search, Filter, View, Edit, Delete)
   ========================================================================== */
function renderDirectoryView(container) {
  const allStudents = loadStudents();
  const uniqueDepts = Array.from(new Set(allStudents.map((s) => s.department))).sort();

  container.innerHTML = `
    <section class="view-panel" aria-labelledby="directory-heading">
      <div class="section-header">
        <div>
          <h2 id="directory-heading" class="section-title">Student Directory</h2>
          <p class="section-subtitle">
            <span id="directory-count-label" class="tabular-nums">${allStudents.length}</span>
            registered ${allStudents.length === 1 ? 'student' : 'students'} stored locally
          </p>
        </div>
        <a href="#register" class="btn btn-primary">Register New Student</a>
      </div>

      ${
        allStudents.length === 0
          ? `
        <div class="surface-card empty-state">
          <div class="empty-icon" aria-hidden="true">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
              <circle cx="9" cy="7" r="4" />
              <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
              <path d="M16 3.13a4 4 0 0 1 0 7.75" />
            </svg>
          </div>
          <h3 class="empty-title">No Students Registered Yet</h3>
          <p class="empty-desc">
            Once students complete the registration form, they will appear here with instant search, profile view, editing, and record management.
          </p>
          <a href="#register" class="btn btn-primary">Register First Student</a>
        </div>
      `
          : `
        <div class="surface-card directory-toolbar">
          <div class="search-box">
            <svg class="search-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <input
              type="search"
              id="directory-search"
              class="input-control"
              placeholder="Search by name, register no., email, college, or skill..."
              aria-label="Search registered students"
            />
          </div>
          <div class="toolbar-controls">
            <select id="directory-dept-filter" class="input-control filter-select" aria-label="Filter by department">
              <option value="">All Departments</option>
              ${uniqueDepts.map((d) => `<option value="${escapeHtml(d)}">${escapeHtml(d)}</option>`).join('')}
            </select>
          </div>
        </div>

        <div id="directory-results-mount"></div>
      `
      }
    </section>
  `;

  if (allStudents.length === 0) return;

  const searchInput = document.getElementById('directory-search');
  const deptSelect = document.getElementById('directory-dept-filter');
  const resultsMount = document.getElementById('directory-results-mount');
  const countLabel = document.getElementById('directory-count-label');

  function renderFilteredResults() {
    if (!resultsMount) return;
    const students = loadStudents();
    const query = (searchInput?.value || '').trim().toLowerCase();
    const deptFilter = deptSelect?.value || '';

    const filtered = students.filter((s) => {
      const matchesDept = !deptFilter || s.department === deptFilter;
      if (!matchesDept) return false;
      if (!query) return true;
      const haystack = [
        s.fullName,
        s.registerNumber,
        s.email,
        s.collegeName,
        s.department,
        s.city,
        s.state,
        ...(s.skills || [])
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(query);
    });

    if (countLabel) {
      countLabel.textContent = String(filtered.length);
    }

    if (filtered.length === 0) {
      resultsMount.innerHTML = `
        <div class="surface-card empty-state">
          <h3 class="empty-title">No Matching Students</h3>
          <p class="empty-desc">Try adjusting your search query or department filter.</p>
          <button type="button" id="clear-directory-filters" class="btn btn-secondary btn-sm">Clear Search &amp; Filters</button>
        </div>
      `;
      document.getElementById('clear-directory-filters')?.addEventListener('click', () => {
        if (searchInput) searchInput.value = '';
        if (deptSelect) deptSelect.value = '';
        renderFilteredResults();
      });
      return;
    }

    resultsMount.innerHTML = `
      <div class="surface-card table-wrap">
        <table class="directory-table">
          <thead>
            <tr>
              <th>Student</th>
              <th>Register No.</th>
              <th>Academic Program</th>
              <th class="num-col">CGPA</th>
              <th class="num-col">Completion</th>
              <th class="num-col">Actions</th>
            </tr>
          </thead>
          <tbody>
            ${filtered
              .map(
                (student) => `
              <tr>
                <td>
                  <div class="student-identity">
                    ${renderAvatarMarkup(student)}
                    <div class="identity-text">
                      <div class="identity-name">${escapeHtml(student.fullName)}</div>
                      <div class="identity-meta">${escapeHtml(student.email)}</div>
                    </div>
                  </div>
                </td>
                <td class="mono">${escapeHtml(student.registerNumber)}</td>
                <td>
                  <div>${escapeHtml(student.department)}</div>
                  <div class="identity-meta">${escapeHtml(student.yearOfStudy)} &middot; ${escapeHtml(student.collegeName)}</div>
                </td>
                <td class="num-col mono">${Number(student.cgpa).toFixed(2)}</td>
                <td class="num-col tabular-nums">${student.completion || calculateStudentCompletion(student)}%</td>
                <td class="num-col">
                  <div class="table-actions">
                    <a href="#profile?id=${encodeURIComponent(student.id)}" class="btn btn-secondary btn-sm">View</a>
                    <a href="#register?edit=${encodeURIComponent(student.id)}" class="btn btn-secondary btn-sm">Edit</a>
                    <button type="button" class="btn btn-danger-outline btn-sm" data-delete-id="${escapeHtml(student.id)}">Delete</button>
                  </div>
                </td>
              </tr>
            `
              )
              .join('')}
          </tbody>
        </table>
      </div>

      <div class="directory-cards">
        ${filtered
          .map(
            (student) => `
          <article class="surface-card directory-mobile-card">
            <div class="student-identity">
              ${renderAvatarMarkup(student)}
              <div class="identity-text">
                <div class="identity-name">${escapeHtml(student.fullName)}</div>
                <div class="identity-meta">${escapeHtml(student.email)}</div>
              </div>
            </div>
            <div class="mobile-card-meta-grid">
              <div>
                <div class="meta-pair-label">Register No.</div>
                <div class="meta-pair-value mono">${escapeHtml(student.registerNumber)}</div>
              </div>
              <div>
                <div class="meta-pair-label">CGPA</div>
                <div class="meta-pair-value mono">${Number(student.cgpa).toFixed(2)}</div>
              </div>
              <div>
                <div class="meta-pair-label">Department</div>
                <div class="meta-pair-value">${escapeHtml(student.department)}</div>
              </div>
              <div>
                <div class="meta-pair-label">Year &amp; Completion</div>
                <div class="meta-pair-value tabular-nums">${escapeHtml(student.yearOfStudy)} &middot; ${student.completion || calculateStudentCompletion(student)}%</div>
              </div>
            </div>
            <div class="mobile-card-actions">
              <a href="#profile?id=${encodeURIComponent(student.id)}" class="btn btn-primary btn-sm">View</a>
              <a href="#register?edit=${encodeURIComponent(student.id)}" class="btn btn-secondary btn-sm">Edit</a>
              <button type="button" class="btn btn-danger-outline btn-sm" data-delete-id="${escapeHtml(student.id)}">Delete</button>
            </div>
          </article>
        `
          )
          .join('')}
      </div>
    `;
  }

  resultsMount?.addEventListener('click', async (e) => {
    const deleteBtn = e.target.closest('[data-delete-id]');
    if (!deleteBtn) return;
    const id = deleteBtn.getAttribute('data-delete-id');
    const student = getStudentById(id);
    if (!student) return;

    const confirmed = await openConfirmModal({
      title: 'Delete Student Record',
      message: `Remove ${student.fullName} (${student.registerNumber}) from the directory? This action cannot be undone.`,
      confirmLabel: 'Delete Student'
    });
    if (!confirmed) return;

    const updated = loadStudents().filter((s) => s.id !== id);
    saveStudents(updated);
    showToast(`Deleted record for ${student.fullName}.`, 'success');
    if (updated.length === 0) {
      renderDirectoryView(container);
    } else {
      renderFilteredResults();
    }
  });

  searchInput?.addEventListener('input', renderFilteredResults);
  deptSelect?.addEventListener('change', renderFilteredResults);

  renderFilteredResults();
}

/* ==========================================================================
   7. View: Student Profile
   ========================================================================== */
function renderProfileDetailsGrid(student) {
  return `
    <div class="profile-grid">
      <section class="surface-card detail-card" aria-labelledby="prof-personal">
        <h3 id="prof-personal" class="detail-card-title">Personal Information</h3>
        <dl class="detail-list">
          <div>
            <dt>Full Name</dt>
            <dd>${escapeHtml(student.fullName)}</dd>
          </div>
          <div>
            <dt>Date of Birth</dt>
            <dd>${escapeHtml(formatDate(student.dob))}</dd>
          </div>
          <div>
            <dt>Gender</dt>
            <dd>${escapeHtml(student.gender)}</dd>
          </div>
          <div>
            <dt>Profile Completion</dt>
            <dd class="tabular-nums">${student.completion || calculateStudentCompletion(student)}%</dd>
          </div>
        </dl>
      </section>

      <section class="surface-card detail-card" aria-labelledby="prof-academic">
        <h3 id="prof-academic" class="detail-card-title">Academic Information</h3>
        <dl class="detail-list">
          <div>
            <dt>Register Number</dt>
            <dd class="mono">${escapeHtml(student.registerNumber)}</dd>
          </div>
          <div>
            <dt>CGPA</dt>
            <dd class="mono">${Number(student.cgpa).toFixed(2)} / 10.00</dd>
          </div>
          <div class="detail-item-full">
            <dt>College Name</dt>
            <dd>${escapeHtml(student.collegeName)}</dd>
          </div>
          <div>
            <dt>Department</dt>
            <dd>${escapeHtml(student.department)}</dd>
          </div>
          <div>
            <dt>Current Year</dt>
            <dd>${escapeHtml(student.yearOfStudy)}</dd>
          </div>
        </dl>
      </section>

      <section class="surface-card detail-card" aria-labelledby="prof-contact">
        <h3 id="prof-contact" class="detail-card-title">Contact Information</h3>
        <dl class="detail-list">
          <div>
            <dt>Email Address</dt>
            <dd>${escapeHtml(student.email)}</dd>
          </div>
          <div>
            <dt>Mobile Number</dt>
            <dd class="mono">${escapeHtml(student.mobile)}</dd>
          </div>
          <div class="detail-item-full">
            <dt>Address</dt>
            <dd>${escapeHtml(student.address)}</dd>
          </div>
          <div>
            <dt>City</dt>
            <dd>${escapeHtml(student.city)}</dd>
          </div>
          <div>
            <dt>State</dt>
            <dd>${escapeHtml(student.state)}</dd>
          </div>
        </dl>
      </section>

      <section class="surface-card detail-card" aria-labelledby="prof-skills-security">
        <h3 id="prof-skills-security" class="detail-card-title">Skills &amp; Account</h3>
        <dl class="detail-list">
          <div>
            <dt>Username</dt>
            <dd class="mono">${escapeHtml(student.username)}</dd>
          </div>
          <div>
            <dt>Registered On</dt>
            <dd>${escapeHtml(formatDate(student.createdAt))}</dd>
          </div>
          <div class="detail-item-full">
            <dt>Skills &amp; Interests</dt>
            <dd>
              ${
                student.skills && student.skills.length > 0
                  ? `<ul class="skills-text-list">${student.skills.map((skill) => `<li class="skill-item">${escapeHtml(skill)}</li>`).join('')}</ul>`
                  : 'No skills listed'
              }
            </dd>
          </div>
        </dl>
      </section>
    </div>
  `;
}

function renderProfileView(container, studentId) {
  const students = loadStudents();

  if (students.length === 0) {
    container.innerHTML = `
      <section class="view-panel">
        <div class="surface-card empty-state">
          <div class="empty-icon" aria-hidden="true">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
              <circle cx="12" cy="7" r="4" />
            </svg>
          </div>
          <h2 class="empty-title">No Student Profile Available</h2>
          <p class="empty-desc">
            Register a student first to inspect their academic credentials, contact details, skills, and completion metrics.
          </p>
          <a href="#register" class="btn btn-primary">Register New Student</a>
        </div>
      </section>
    `;
    return;
  }

  const student = getStudentById(studentId) || students[students.length - 1];
  const completion = student.completion || calculateStudentCompletion(student);

  container.innerHTML = `
    <section class="view-panel" aria-labelledby="profile-student-name">
      <div class="profile-toolbar">
        <div class="profile-switcher">
          <label for="profile-student-select" class="profile-switcher-label">Viewing Profile:</label>
          <select id="profile-student-select" class="input-control filter-select">
            ${students
              .map(
                (s) => `
              <option value="${escapeHtml(s.id)}" ${s.id === student.id ? 'selected' : ''}>
                ${escapeHtml(s.fullName)} (${escapeHtml(s.registerNumber)})
              </option>
            `
              )
              .join('')}
          </select>
        </div>
        <a href="#directory" class="btn btn-secondary btn-sm">Back to Directory</a>
      </div>

      <div class="surface-card profile-hero">
        <div class="profile-hero-left">
          ${renderAvatarMarkup(student, 'avatar-lg')}
          <div>
            <h2 id="profile-student-name" class="profile-title">${escapeHtml(student.fullName)}</h2>
            <p class="profile-subline">
              <span class="mono">${escapeHtml(student.registerNumber)}</span>
              <span aria-hidden="true"> &middot; </span>
              <span>${escapeHtml(student.department)}</span>
              <span aria-hidden="true"> &middot; </span>
              <span>${escapeHtml(student.yearOfStudy)}</span>
              <span aria-hidden="true"> &middot; </span>
              <span class="tabular-nums">${completion}% Complete</span>
            </p>
          </div>
        </div>
        <div class="profile-hero-right">
          <a href="#register?edit=${encodeURIComponent(student.id)}" class="btn btn-primary">Edit Profile</a>
          <button type="button" id="profile-delete-btn" class="btn btn-danger-outline">Delete Student</button>
        </div>
      </div>

      ${renderProfileDetailsGrid(student)}
    </section>
  `;

  document.getElementById('profile-student-select')?.addEventListener('change', (e) => {
    const selectedId = e.target.value;
    if (selectedId) {
      navigateTo(`#profile?id=${encodeURIComponent(selectedId)}`);
    }
  });

  document.getElementById('profile-delete-btn')?.addEventListener('click', async () => {
    const confirmed = await openConfirmModal({
      title: 'Delete Student Record',
      message: `Remove ${student.fullName} (${student.registerNumber}) permanently?`,
      confirmLabel: 'Delete Student'
    });
    if (!confirmed) return;

    const updated = loadStudents().filter((s) => s.id !== student.id);
    saveStudents(updated);
    showToast(`Deleted profile for ${student.fullName}.`, 'success');
    navigateTo(updated.length > 0 ? '#directory' : '#dashboard');
  });
}

/* ==========================================================================
   8. View: Registration Success Page
   ========================================================================== */
function renderSuccessView(container, studentId, mode) {
  const students = loadStudents();
  const student = getStudentById(studentId) || students[students.length - 1];

  if (!student) {
    navigateTo('#dashboard');
    return;
  }

  const isUpdated = mode === 'updated';

  container.innerHTML = `
    <section class="view-panel" aria-labelledby="success-heading">
      <div class="success-hero">
        <div class="success-hero-content">
          <div class="success-check-mark" aria-hidden="true">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="20 6 9 17 4 12" />
            </svg>
          </div>
          <div>
            <h2 id="success-heading">${isUpdated ? 'Student Profile Updated' : 'Student Registration Successful'}</h2>
            <p>
              <strong>${escapeHtml(student.fullName)}</strong> (<span class="mono">${escapeHtml(student.registerNumber)}</span>) has been saved to the Smart Student Portal directory.
            </p>
          </div>
        </div>
        <div class="success-actions">
          <a href="#profile?id=${encodeURIComponent(student.id)}" class="btn btn-white">View Student Profile</a>
          <a href="#directory" class="btn btn-royal">Go to Directory</a>
          <a href="#register" class="btn btn-navy">Register Another</a>
        </div>
      </div>

      ${renderProfileDetailsGrid(student)}
    </section>
  `;
}

/* ==========================================================================
   9. Bootstrap Application
   ========================================================================== */
function bootstrap() {
  initSidebarEvents();
  initModalEvents();
  window.addEventListener('hashchange', renderCurrentRoute);
  renderCurrentRoute();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap);
} else {
  bootstrap();
}
