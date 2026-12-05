import { Collapse, Modal } from 'bootstrap';
import {
  isSupportedUpload,
  loadPortfolioState,
  readFileAsDataUrl,
  resetPortfolioState,
  savePortfolioState,
} from './storage.js';

const SKILL_CATEGORY_LABELS = {
  programming: 'Programming',
  web: 'Web Development',
  database: 'Database',
  interests: 'Core Interests',
};

const SKILL_CATEGORY_ICONS = {
  programming: 'bi-code-slash',
  web: 'bi-window-sidebar',
  database: 'bi-database',
  interests: 'bi-cpu',
};

let portfolioState = null;
let activeSkillFilter = 'all';
let isEditMode = false;
let pendingBatchFiles = [];
let pendingSingleFile = null;
let removeSingleFileFlag = false;

/** @type {Modal | null} */
let lightboxModal = null;
/** @type {Modal | null} */
let editorModal = null;
/** @type {{ mode: 'add' | 'edit', type: string, id?: string } | null} */
let currentEditorContext = null;

function createEl(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined && text !== null) el.textContent = text;
  return el;
}

function generateId(prefix) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function isPdfFile(fileType, fileData, fileName) {
  return (
    (fileType && fileType.toLowerCase() === 'application/pdf') ||
    (fileData && fileData.startsWith('data:application/pdf')) ||
    (fileName && fileName.toLowerCase().endsWith('.pdf'))
  );
}

function titleFromFilename(name) {
  return name
    .replace(/\.[^/.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
}

function sanitizeUrl(url) {
  const trimmed = (url || '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.href;
    }
  } catch {
    return '';
  }
  return '';
}

function openLightbox({ meta, title, subtitle, description, fileData, fileType, fileName }) {
  if (!lightboxModal) return;

  const metaEl = document.getElementById('lightboxMeta');
  const titleEl = document.getElementById('lightboxTitle');
  const stageEl = document.getElementById('lightboxMediaContainer');
  const subtitleEl = document.getElementById('lightboxSubtitle');
  const descEl = document.getElementById('lightboxDescription');
  const downloadEl = document.getElementById('lightboxDownloadLink');

  if (metaEl) metaEl.textContent = meta || '';
  if (titleEl) titleEl.textContent = title || '';
  if (subtitleEl) subtitleEl.textContent = subtitle || '';
  if (descEl) descEl.textContent = description || '';

  if (stageEl) {
    stageEl.innerHTML = '';
    if (isPdfFile(fileType, fileData, fileName)) {
      const iframe = createEl('iframe', 'lightbox-pdf-frame');
      iframe.src = fileData;
      iframe.title = title || 'PDF Preview';
      stageEl.appendChild(iframe);
    } else if (fileData) {
      const img = createEl('img', 'lightbox-full-img');
      img.src = fileData;
      img.alt = title || 'Uploaded preview';
      img.referrerPolicy = 'no-referrer';
      stageEl.appendChild(img);
    }
  }

  if (downloadEl instanceof HTMLAnchorElement) {
    if (fileData) {
      downloadEl.href = fileData;
      downloadEl.download = fileName || 'document';
      downloadEl.classList.remove('d-none');
    } else {
      downloadEl.classList.add('d-none');
    }
  }

  lightboxModal.show();
}

function createMediaPreviewElement(fileData, fileType, fileName, altText, onClick) {
  const btn = createEl('button', 'certificate-frame-btn');
  btn.type = 'button';
  btn.setAttribute('aria-label', `View full-size ${altText}`);
  btn.addEventListener('click', onClick);

  if (isPdfFile(fileType, fileData, fileName)) {
    const pdfBox = createEl('div', 'pdf-card-preview');
    const icon = createEl('i', 'bi bi-file-earmark-pdf');
    icon.setAttribute('aria-hidden', 'true');
    const nameSpan = createEl('span', 'pdf-card-name', fileName || 'Certificate.pdf');
    const hintSpan = createEl('span', 'small text-muted', 'PDF Document · Click to view');
    pdfBox.append(icon, nameSpan, hintSpan);
    btn.appendChild(pdfBox);
  } else {
    const img = createEl('img', 'certificate-thumb-img');
    img.src = fileData;
    img.alt = altText;
    img.referrerPolicy = 'no-referrer';
    btn.appendChild(img);

    const hint = createEl('span', 'certificate-zoom-hint');
    const zoomIcon = createEl('i', 'bi bi-arrows-fullscreen');
    zoomIcon.setAttribute('aria-hidden', 'true');
    hint.append(zoomIcon, document.createTextNode('View Full Size'));
    btn.appendChild(hint);
  }

  return btn;
}

function createManageFooter(type, item, hasMedia = true) {
  const footer = createEl('div', 'card-manage-footer edit-only-block align-items-center');

  const editBtn = createEl('button', 'btn btn-card-action text-nowrap', 'Edit');
  editBtn.type = 'button';
  const editIcon = createEl('i', 'bi bi-pencil me-1');
  editIcon.setAttribute('aria-hidden', 'true');
  editBtn.prepend(editIcon);
  editBtn.addEventListener('click', () => openEditorModal('edit', type, item.id));
  footer.appendChild(editBtn);

  if (hasMedia) {
    const replaceBtn = createEl('button', 'btn btn-card-action text-nowrap', 'Replace File');
    replaceBtn.type = 'button';
    const replaceIcon = createEl('i', 'bi bi-arrow-repeat me-1');
    replaceIcon.setAttribute('aria-hidden', 'true');
    replaceBtn.prepend(replaceIcon);
    replaceBtn.addEventListener('click', () => openEditorModal('edit', type, item.id, true));
    footer.appendChild(replaceBtn);
  }

  const removeBtn = createEl('button', 'btn btn-card-danger text-nowrap ms-auto', 'Remove');
  removeBtn.type = 'button';
  const trashIcon = createEl('i', 'bi bi-trash me-1');
  trashIcon.setAttribute('aria-hidden', 'true');
  removeBtn.prepend(trashIcon);
  removeBtn.addEventListener('click', () => handleRemoveItem(type, item.id));
  footer.appendChild(removeBtn);

  return footer;
}

function renderProfileAndCounters() {
  if (!portfolioState) return;
  const imgEl = document.getElementById('heroProfileImg');
  const fallbackEl = document.getElementById('portrait-fallback');
  if (imgEl instanceof HTMLImageElement) {
    imgEl.src = portfolioState.profile.photo;
    imgEl.classList.remove('d-none');
  }
  if (fallbackEl) {
    fallbackEl.classList.add('d-none');
  }

  const countersEl = document.getElementById('summaryCounters');
  if (countersEl) {
    const certCount = portfolioState.certifications.length;
    const achCount = portfolioState.achievements.length;
    countersEl.textContent = `${certCount} Certification${certCount === 1 ? '' : 's'} · ${achCount} Achievement${achCount === 1 ? '' : 's'}`;
  }
}

function renderSkills() {
  const grid = document.getElementById('skillsGrid');
  if (!grid || !portfolioState) return;
  grid.innerHTML = '';

  const filtered = portfolioState.skills.filter(
    (skill) => activeSkillFilter === 'all' || skill.category === activeSkillFilter
  );

  if (!filtered.length) {
    const emptyCol = createEl('div', 'col-12');
    const emptyBox = createEl(
      'div',
      'p-4 border rounded-3 text-center text-muted bg-light',
      'No skills listed in this category yet. Click "Add Skill" to add one.'
    );
    emptyCol.appendChild(emptyBox);
    grid.appendChild(emptyCol);
    return;
  }

  filtered.forEach((skill) => {
    const col = createEl('div', 'col-md-6 col-lg-4 skill-card-col');
    const card = createEl('article', 'skill-surface-card h-100 d-flex flex-column');

    const top = createEl('div', 'skill-card-top');
    const catSpan = createEl(
      'span',
      'skill-category-text',
      skill.categoryLabel || SKILL_CATEGORY_LABELS[skill.category] || 'Skill'
    );
    const icon = createEl('i', `bi ${SKILL_CATEGORY_ICONS[skill.category] || 'bi-check2-circle'} skill-mark`);
    icon.setAttribute('aria-hidden', 'true');
    top.append(catSpan, icon);

    const nameEl = createEl('h3', 'skill-name', skill.name);
    const descEl = createEl('p', 'skill-desc flex-grow-1', skill.description || '');

    card.append(top, nameEl, descEl, createManageFooter('skill', skill, false));
    col.appendChild(card);
    grid.appendChild(col);
  });
}

function renderCertifications() {
  const grid = document.getElementById('certificationsGrid');
  if (!grid || !portfolioState) return;
  grid.innerHTML = '';

  if (!portfolioState.certifications.length) {
    const emptyCol = createEl('div', 'col-12');
    const emptyBox = createEl(
      'div',
      'p-5 border rounded-4 text-center text-muted bg-white',
      'No certificates uploaded yet. Click "Upload Certificate" to add JPG, PNG, or PDF certificates.'
    );
    emptyCol.appendChild(emptyBox);
    grid.appendChild(emptyCol);
    return;
  }

  portfolioState.certifications.forEach((cert) => {
    const col = createEl('div', 'col-md-6 col-lg-4');
    const card = createEl('article', 'gallery-card h-100 d-flex flex-column');

    const mediaBtn = createMediaPreviewElement(
      cert.fileData,
      cert.fileType,
      cert.fileName,
      cert.title,
      () =>
        openLightbox({
          meta: `Certification · ${cert.date || ''}`,
          title: cert.title,
          subtitle: cert.organization,
          description: cert.credentialInfo || '',
          fileData: cert.fileData,
          fileType: cert.fileType,
          fileName: cert.fileName,
        })
    );

    const body = createEl('div', 'gallery-card-body d-flex flex-column flex-grow-1');
    const meta = createEl('p', 'gallery-meta', cert.date || 'Completed');
    const title = createEl('h3', 'gallery-title', cert.title);
    const org = createEl('p', 'gallery-org', cert.organization);
    const info = createEl('p', 'gallery-desc flex-grow-1', cert.credentialInfo || '');

    const viewRow = createEl('div', 'pt-3');
    const viewBtn = createEl('button', 'btn btn-card-action d-inline-flex text-nowrap', 'View Full Size');
    viewBtn.type = 'button';
    const zoomIcon = createEl('i', 'bi bi-arrows-fullscreen me-1');
    zoomIcon.setAttribute('aria-hidden', 'true');
    viewBtn.prepend(zoomIcon);
    viewBtn.addEventListener('click', () =>
      openLightbox({
        meta: `Certification · ${cert.date || ''}`,
        title: cert.title,
        subtitle: cert.organization,
        description: cert.credentialInfo || '',
        fileData: cert.fileData,
        fileType: cert.fileType,
        fileName: cert.fileName,
      })
    );
    viewRow.appendChild(viewBtn);

    body.append(meta, title, org, info, viewRow, createManageFooter('certification', cert, true));
    card.append(mediaBtn, body);
    col.appendChild(card);
    grid.appendChild(col);
  });
}

function renderAchievements() {
  const grid = document.getElementById('achievementsGrid');
  if (!grid || !portfolioState) return;
  grid.innerHTML = '';

  if (!portfolioState.achievements.length) {
    const emptyCol = createEl('div', 'col-12');
    const emptyBox = createEl(
      'div',
      'p-5 border rounded-4 text-center text-muted bg-light',
      'No achievements uploaded yet. Click "Add Achievement" to add recognition photos or certificates.'
    );
    emptyCol.appendChild(emptyBox);
    grid.appendChild(emptyCol);
    return;
  }

  portfolioState.achievements.forEach((ach) => {
    const col = createEl('div', 'col-md-6');
    const card = createEl('article', 'gallery-card h-100 d-flex flex-column');

    const mediaBtn = createMediaPreviewElement(
      ach.fileData,
      ach.fileType,
      ach.fileName,
      ach.title,
      () =>
        openLightbox({
          meta: `Achievement · ${ach.date || ''}`,
          title: ach.title,
          subtitle: `${ach.eventName}${ach.organization ? ` · ${ach.organization}` : ''}`,
          description: ach.description || '',
          fileData: ach.fileData,
          fileType: ach.fileType,
          fileName: ach.fileName,
        })
    );

    const body = createEl('div', 'gallery-card-body d-flex flex-column flex-grow-1');
    const meta = createEl('p', 'gallery-meta', `${ach.eventName}${ach.date ? ` · ${ach.date}` : ''}`);
    const title = createEl('h3', 'gallery-title', ach.title);
    const org = createEl('p', 'gallery-org', ach.organization);
    const desc = createEl('p', 'gallery-desc flex-grow-1', ach.description || '');

    const viewRow = createEl('div', 'pt-3');
    const viewBtn = createEl('button', 'btn btn-card-action d-inline-flex text-nowrap', 'View Full Size');
    viewBtn.type = 'button';
    const zoomIcon = createEl('i', 'bi bi-arrows-fullscreen me-1');
    zoomIcon.setAttribute('aria-hidden', 'true');
    viewBtn.prepend(zoomIcon);
    viewBtn.addEventListener('click', () =>
      openLightbox({
        meta: `Achievement · ${ach.date || ''}`,
        title: ach.title,
        subtitle: `${ach.eventName}${ach.organization ? ` · ${ach.organization}` : ''}`,
        description: ach.description || '',
        fileData: ach.fileData,
        fileType: ach.fileType,
        fileName: ach.fileName,
      })
    );
    viewRow.appendChild(viewBtn);

    body.append(meta, title, org, desc, viewRow, createManageFooter('achievement', ach, true));
    card.append(mediaBtn, body);
    col.appendChild(card);
    grid.appendChild(col);
  });
}

function renderProjects() {
  const grid = document.getElementById('projectsGrid');
  if (!grid || !portfolioState) return;
  grid.innerHTML = '';

  if (!portfolioState.projects.length) {
    const emptyCol = createEl('div', 'col-12');
    const emptyBox = createEl(
      'div',
      'p-5 border rounded-4 text-center text-muted bg-white',
      'No projects added yet. Click "Add Project" to showcase a build.'
    );
    emptyCol.appendChild(emptyBox);
    grid.appendChild(emptyCol);
    return;
  }

  portfolioState.projects.forEach((proj, index) => {
    const col = createEl('div', 'col-lg-6');
    const card = createEl('article', 'project-card h-100 d-flex flex-column');

    if (proj.fileData) {
      const mediaWrap = createEl('div', 'project-screenshot-wrap');
      mediaWrap.addEventListener('click', () =>
        openLightbox({
          meta: proj.category || 'Project Screenshot',
          title: proj.title,
          subtitle: proj.technologies || '',
          description: proj.description || '',
          fileData: proj.fileData,
          fileType: proj.fileType,
          fileName: proj.fileName,
        })
      );
      const img = createEl('img', 'project-screenshot-img');
      img.src = proj.fileData;
      img.alt = `${proj.title} screenshot`;
      img.referrerPolicy = 'no-referrer';
      mediaWrap.appendChild(img);
      card.appendChild(mediaWrap);
    }

    const body = createEl('div', 'project-body d-flex flex-column flex-grow-1');
    const num = String(index + 1).padStart(2, '0');
    const meta = createEl('p', 'project-meta', `${num} · ${proj.category || 'Project'}`);
    const title = createEl('h3', 'project-title', proj.title);
    const summary = createEl('p', 'project-summary flex-grow-1', proj.description || '');
    const tech = createEl('p', 'project-tech-line', `Technologies: ${proj.technologies || 'Not specified'}`);

    body.append(meta, title, summary, tech);

    const safeGitHub = sanitizeUrl(proj.githubUrl);
    const safeDemo = sanitizeUrl(proj.demoUrl);
    if (safeGitHub || safeDemo) {
      const linksRow = createEl('div', 'd-flex flex-wrap gap-2 pt-3');
      if (safeGitHub) {
        const ghLink = createEl('a', 'project-link-btn text-nowrap', 'GitHub');
        ghLink.href = safeGitHub;
        ghLink.target = '_blank';
        ghLink.rel = 'noopener noreferrer';
        const ghIcon = createEl('i', 'bi bi-github me-1');
        ghIcon.setAttribute('aria-hidden', 'true');
        ghLink.prepend(ghIcon);
        linksRow.appendChild(ghLink);
      }
      if (safeDemo) {
        const demoLink = createEl('a', 'project-link-btn text-nowrap', 'Live Demo');
        demoLink.href = safeDemo;
        demoLink.target = '_blank';
        demoLink.rel = 'noopener noreferrer';
        const demoIcon = createEl('i', 'bi bi-box-arrow-up-right me-1');
        demoIcon.setAttribute('aria-hidden', 'true');
        demoLink.prepend(demoIcon);
        linksRow.appendChild(demoLink);
      }
      body.appendChild(linksRow);
    }

    body.appendChild(createManageFooter('project', proj, true));
    card.appendChild(body);
    col.appendChild(card);
    grid.appendChild(col);
  });
}

function renderExperienceTimeline() {
  const timeline = document.getElementById('experienceTimeline');
  if (!timeline || !portfolioState) return;
  timeline.innerHTML = '';

  if (!portfolioState.experiences.length) {
    const emptyBox = createEl(
      'div',
      'p-5 border rounded-4 text-center text-muted bg-light',
      'No experience entries added yet. Click "Add Experience" to create a timeline item.'
    );
    timeline.appendChild(emptyBox);
    return;
  }

  portfolioState.experiences.forEach((exp) => {
    const entry = createEl('article', 'timeline-entry');
    const marker = createEl('div', 'timeline-marker');
    marker.setAttribute('aria-hidden', 'true');

    const card = createEl('div', 'timeline-card');
    const layout = createEl(
      'div',
      'd-flex flex-column flex-md-row align-items-start justify-content-between gap-4'
    );

    const textCol = createEl('div', 'flex-grow-1');
    const period = createEl(
      'p',
      'timeline-period mb-1',
      `${exp.period || ''}${exp.type ? ` · ${exp.type}` : ''}`
    );
    const role = createEl('h3', 'timeline-role', exp.role);
    const company = createEl('p', 'timeline-company', exp.company);
    const outcomes = createEl('p', 'timeline-outcomes', exp.outcomes || '');

    textCol.append(period, role, company, outcomes, createManageFooter('experience', exp, true));
    layout.appendChild(textCol);

    if (exp.fileData) {
      const certBtn = createEl('button', 'timeline-cert-thumb-btn');
      certBtn.type = 'button';
      certBtn.setAttribute('aria-label', `View certificate for ${exp.role} at ${exp.company}`);
      certBtn.addEventListener('click', () =>
        openLightbox({
          meta: `${exp.type || 'Experience'} · ${exp.period || ''}`,
          title: `${exp.role} — ${exp.company}`,
          subtitle: exp.company,
          description: exp.outcomes || '',
          fileData: exp.fileData,
          fileType: exp.fileType,
          fileName: exp.fileName,
        })
      );

      if (isPdfFile(exp.fileType, exp.fileData, exp.fileName)) {
        const icon = createEl('i', 'bi bi-file-earmark-pdf fs-2 text-primary');
        icon.setAttribute('aria-hidden', 'true');
        const label = createEl('span', 'small fw-semibold mt-1 text-navy', 'View PDF');
        certBtn.append(icon, label);
      } else {
        const thumb = createEl('img', 'timeline-cert-thumb-img');
        thumb.src = exp.fileData;
        thumb.alt = `${exp.company} certificate`;
        thumb.referrerPolicy = 'no-referrer';
        certBtn.appendChild(thumb);
      }

      layout.appendChild(certBtn);
    }

    card.appendChild(layout);
    entry.append(marker, card);
    timeline.appendChild(entry);
  });
}

function renderAll() {
  renderProfileAndCounters();
  renderSkills();
  renderCertifications();
  renderAchievements();
  renderProjects();
  renderExperienceTimeline();
}

async function handleRemoveItem(type, id) {
  if (!portfolioState) return;
  if (type === 'skill') {
    portfolioState.skills = portfolioState.skills.filter((s) => s.id !== id);
  } else if (type === 'certification') {
    portfolioState.certifications = portfolioState.certifications.filter((c) => c.id !== id);
  } else if (type === 'achievement') {
    portfolioState.achievements = portfolioState.achievements.filter((a) => a.id !== id);
  } else if (type === 'project') {
    portfolioState.projects = portfolioState.projects.filter((p) => p.id !== id);
  } else if (type === 'experience') {
    portfolioState.experiences = portfolioState.experiences.filter((e) => e.id !== id);
  }
  await savePortfolioState(portfolioState);
  renderAll();
}

function renderSinglePreviewBox(container, fileObj) {
  container.innerHTML = '';
  if (!fileObj || !fileObj.fileData) return;

  const box = createEl('div', 'upload-preview-card mt-3');
  const label = createEl('p', 'small fw-semibold text-navy mb-2', `Preview: ${fileObj.fileName || 'Uploaded file'}`);
  box.appendChild(label);

  if (isPdfFile(fileObj.fileType, fileObj.fileData, fileObj.fileName)) {
    const pdfLine = createEl(
      'div',
      'd-flex align-items-center gap-2 p-2 bg-white border rounded-2',
      fileObj.fileName || 'Document.pdf'
    );
    const pdfIcon = createEl('i', 'bi bi-file-earmark-pdf fs-4 text-primary');
    pdfIcon.setAttribute('aria-hidden', 'true');
    pdfLine.prepend(pdfIcon);
    box.appendChild(pdfLine);
  } else {
    const img = createEl('img', 'upload-preview-thumb');
    img.src = fileObj.fileData;
    img.alt = 'File preview';
    box.appendChild(img);
  }

  container.appendChild(box);
}

function renderBatchUploadList(container, type) {
  container.innerHTML = '';
  if (!pendingBatchFiles.length) return;

  pendingBatchFiles.forEach((entry, idx) => {
    const wrapper = createEl('div', 'upload-preview-card mb-3');
    const row = createEl('div', 'row g-3 align-items-start');

    const mediaCol = createEl('div', 'col-md-4');
    if (isPdfFile(entry.fileType, entry.fileData, entry.fileName)) {
      const pdfBox = createEl(
        'div',
        'p-3 bg-white border rounded-2 text-center',
        entry.fileName || 'Certificate.pdf'
      );
      const icon = createEl('i', 'bi bi-file-earmark-pdf fs-2 text-primary d-block mb-1');
      icon.setAttribute('aria-hidden', 'true');
      pdfBox.prepend(icon);
      mediaCol.appendChild(pdfBox);
    } else {
      const img = createEl('img', 'upload-preview-thumb');
      img.src = entry.fileData;
      img.alt = entry.title;
      mediaCol.appendChild(img);
    }

    const fieldsCol = createEl('div', 'col-md-8');
    const titleInput = createEl('input', 'form-control form-control-sm mb-2');
    titleInput.type = 'text';
    titleInput.required = true;
    titleInput.placeholder = type === 'certification' ? 'Certificate Title' : 'Achievement Title';
    titleInput.value = entry.title;
    titleInput.addEventListener('input', () => {
      entry.title = titleInput.value;
    });

    if (type === 'achievement') {
      const eventInput = createEl('input', 'form-control form-control-sm mb-2');
      eventInput.type = 'text';
      eventInput.placeholder = 'Event Name';
      eventInput.value = entry.eventName || '';
      eventInput.addEventListener('input', () => {
        entry.eventName = eventInput.value;
      });
      fieldsCol.append(titleInput, eventInput);
    } else {
      fieldsCol.append(titleInput);
    }

    const orgInput = createEl('input', 'form-control form-control-sm mb-2');
    orgInput.type = 'text';
    orgInput.placeholder = 'Issuing Organization';
    orgInput.value = entry.organization || '';
    orgInput.addEventListener('input', () => {
      entry.organization = orgInput.value;
    });

    const dateInput = createEl('input', 'form-control form-control-sm mb-2');
    dateInput.type = 'text';
    dateInput.placeholder = 'Completion / Event Date (e.g. August 2026)';
    dateInput.value = entry.date || '';
    dateInput.addEventListener('input', () => {
      entry.date = dateInput.value;
    });

    const descInput = createEl('textarea', 'form-control form-control-sm');
    descInput.rows = 2;
    descInput.placeholder = type === 'certification' ? 'Credential ID or notes (optional)' : 'Achievement description';
    descInput.value = entry.description || '';
    descInput.addEventListener('input', () => {
      entry.description = descInput.value;
    });

    const removeItemBtn = createEl('button', 'btn btn-card-danger mt-2 d-inline-flex', 'Remove from queue');
    removeItemBtn.type = 'button';
    removeItemBtn.addEventListener('click', () => {
      pendingBatchFiles.splice(idx, 1);
      renderBatchUploadList(container, type);
    });

    fieldsCol.append(orgInput, dateInput, descInput, removeItemBtn);
    row.append(mediaCol, fieldsCol);
    wrapper.appendChild(row);
    container.appendChild(wrapper);
  });
}

function addFormField(parent, { id, label, type = 'text', value = '', placeholder = '', required = false, rows = 3 }) {
  const group = createEl('div', 'mb-3');
  const labelEl = createEl('label', 'form-label fw-semibold small text-navy', label);
  labelEl.htmlFor = id;
  group.appendChild(labelEl);

  if (type === 'textarea') {
    const textarea = createEl('textarea', 'form-control');
    textarea.id = id;
    textarea.rows = rows;
    textarea.value = value;
    textarea.placeholder = placeholder;
    if (required) textarea.required = true;
    group.appendChild(textarea);
  } else {
    const input = createEl('input', 'form-control');
    input.id = id;
    input.type = type;
    input.value = value;
    input.placeholder = placeholder;
    if (required) input.required = true;
    group.appendChild(input);
  }

  parent.appendChild(group);
}

function openEditorModal(mode, type, id = '', focusUpload = false) {
  if (!editorModal || !portfolioState) return;
  currentEditorContext = { mode, type, id };
  pendingBatchFiles = [];
  pendingSingleFile = null;
  removeSingleFileFlag = false;

  const kickerEl = document.getElementById('editorModalKicker');
  const titleEl = document.getElementById('editorModalTitle');
  const bodyEl = document.getElementById('editorModalBody');
  const errorEl = document.getElementById('editorFormError');
  const submitBtn = document.getElementById('editorSubmitBtn');

  if (!bodyEl) return;
  bodyEl.innerHTML = '';
  if (errorEl) errorEl.textContent = '';

  const typeLabelMap = {
    'profile-photo': 'Profile Photo',
    skill: 'Technical Skill',
    certification: 'Certificate',
    achievement: 'Achievement',
    project: 'Project',
    experience: 'Experience & Internship',
  };

  if (kickerEl) kickerEl.textContent = mode === 'add' ? 'Add New Entry' : 'Edit Portfolio Entry';
  if (titleEl) {
    titleEl.textContent =
      type === 'profile-photo'
        ? 'Update Profile Photograph'
        : `${mode === 'add' ? 'Add' : 'Edit'} ${typeLabelMap[type] || 'Item'}`;
  }
  if (submitBtn) {
    submitBtn.textContent = mode === 'add' ? 'Save to Portfolio' : 'Update Entry';
  }

  if (type === 'profile-photo') {
    const fileGroup = createEl('div', 'mb-3');
    const lbl = createEl('label', 'form-label fw-semibold small text-navy', 'Upload Profile Image (JPG, JPEG, PNG)');
    lbl.htmlFor = 'singleUploadInput';
    const fileInput = createEl('input', 'form-control');
    fileInput.type = 'file';
    fileInput.id = 'singleUploadInput';
    fileInput.accept = '.jpg,.jpeg,.png,image/jpeg,image/png';
    const previewBox = createEl('div');
    renderSinglePreviewBox(previewBox, {
      fileData: portfolioState.profile.photo,
      fileType: 'image/png',
      fileName: 'Current Profile Photo',
    });

    fileInput.addEventListener('change', async () => {
      const file = fileInput.files?.[0];
      if (!file) return;
      if (!isSupportedUpload(file, false)) {
        if (errorEl) errorEl.textContent = 'Please select a JPG, JPEG, or PNG image.';
        return;
      }
      if (errorEl) errorEl.textContent = '';
      pendingSingleFile = await readFileAsDataUrl(file);
      renderSinglePreviewBox(previewBox, pendingSingleFile);
    });

    fileGroup.append(lbl, fileInput, previewBox);
    bodyEl.appendChild(fileGroup);
  } else if (type === 'skill') {
    const existing =
      mode === 'edit' ? portfolioState.skills.find((s) => s.id === id) : null;

    addFormField(bodyEl, {
      id: 'skillNameInput',
      label: 'Skill Name',
      value: existing?.name || '',
      placeholder: 'e.g. Python, SQL, Machine Learning',
      required: true,
    });

    const catGroup = createEl('div', 'mb-3');
    const catLabel = createEl('label', 'form-label fw-semibold small text-navy', 'Category');
    catLabel.htmlFor = 'skillCategorySelect';
    const select = createEl('select', 'form-select');
    select.id = 'skillCategorySelect';
    Object.entries(SKILL_CATEGORY_LABELS).forEach(([val, text]) => {
      const opt = createEl('option', '', text);
      opt.value = val;
      if ((existing?.category || 'programming') === val) opt.selected = true;
      select.appendChild(opt);
    });
    catGroup.append(catLabel, select);
    bodyEl.appendChild(catGroup);

    addFormField(bodyEl, {
      id: 'skillDescInput',
      label: 'Accurate Description (No exaggerated proficiency)',
      type: 'textarea',
      value: existing?.description || '',
      placeholder: 'Describe how you apply this skill in coursework or projects.',
      rows: 2,
    });
  } else if (type === 'certification' && mode === 'add') {
    const info = createEl(
      'p',
      'small text-muted mb-3',
      'Select one or multiple certificate files (JPG, JPEG, PNG, or PDF). Preview and edit details below before saving.'
    );
    const fileInput = createEl('input', 'form-control mb-3');
    fileInput.type = 'file';
    fileInput.id = 'batchUploadInput';
    fileInput.multiple = true;
    fileInput.accept = '.jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf';

    const batchContainer = createEl('div');
    fileInput.addEventListener('change', async () => {
      const files = Array.from(fileInput.files || []);
      if (!files.length) return;

      for (const file of files) {
        if (!isSupportedUpload(file, true)) {
          if (errorEl) errorEl.textContent = `Unsupported file "${file.name}". Use JPG, JPEG, PNG, or PDF.`;
          continue;
        }
        const read = await readFileAsDataUrl(file);
        pendingBatchFiles.push({
          ...read,
          title: titleFromFilename(file.name),
          organization: '',
          date: '',
          description: '',
        });
      }
      renderBatchUploadList(batchContainer, 'certification');
    });

    bodyEl.append(info, fileInput, batchContainer);
  } else if (type === 'achievement' && mode === 'add') {
    const info = createEl(
      'p',
      'small text-muted mb-3',
      'Select one or multiple achievement photos or certificates (JPG, JPEG, PNG, or PDF) to preview before adding.'
    );
    const fileInput = createEl('input', 'form-control mb-3');
    fileInput.type = 'file';
    fileInput.id = 'batchUploadInput';
    fileInput.multiple = true;
    fileInput.accept = '.jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf';

    const batchContainer = createEl('div');
    fileInput.addEventListener('change', async () => {
      const files = Array.from(fileInput.files || []);
      if (!files.length) return;

      for (const file of files) {
        if (!isSupportedUpload(file, true)) {
          if (errorEl) errorEl.textContent = `Unsupported file "${file.name}". Use JPG, JPEG, PNG, or PDF.`;
          continue;
        }
        const read = await readFileAsDataUrl(file);
        pendingBatchFiles.push({
          ...read,
          title: titleFromFilename(file.name),
          eventName: '',
          organization: '',
          date: '',
          description: '',
        });
      }
      renderBatchUploadList(batchContainer, 'achievement');
    });

    bodyEl.append(info, fileInput, batchContainer);
  } else if (type === 'certification' && mode === 'edit') {
    const existing = portfolioState.certifications.find((c) => c.id === id);
    if (!existing) return;

    addFormField(bodyEl, {
      id: 'certTitleInput',
      label: 'Certificate Title',
      value: existing.title,
      required: true,
    });
    addFormField(bodyEl, {
      id: 'certOrgInput',
      label: 'Issuing Organization',
      value: existing.organization,
      required: true,
    });
    addFormField(bodyEl, {
      id: 'certDateInput',
      label: 'Completion Date',
      value: existing.date,
    });
    addFormField(bodyEl, {
      id: 'certInfoInput',
      label: 'Credential Details / Notes',
      type: 'textarea',
      value: existing.credentialInfo || '',
      rows: 2,
    });

    appendSingleFileControl(bodyEl, {
      existing,
      label: 'Replace Certificate File (JPG, JPEG, PNG, or PDF)',
      allowPdf: true,
      optional: false,
      errorEl,
    });
  } else if (type === 'achievement' && mode === 'edit') {
    const existing = portfolioState.achievements.find((a) => a.id === id);
    if (!existing) return;

    addFormField(bodyEl, {
      id: 'achTitleInput',
      label: 'Achievement Title',
      value: existing.title,
      required: true,
    });
    addFormField(bodyEl, {
      id: 'achEventInput',
      label: 'Event Name',
      value: existing.eventName,
      required: true,
    });
    addFormField(bodyEl, {
      id: 'achOrgInput',
      label: 'Organization',
      value: existing.organization,
    });
    addFormField(bodyEl, {
      id: 'achDateInput',
      label: 'Date',
      value: existing.date,
    });
    addFormField(bodyEl, {
      id: 'achDescInput',
      label: 'Description',
      type: 'textarea',
      value: existing.description || '',
      rows: 3,
    });

    appendSingleFileControl(bodyEl, {
      existing,
      label: 'Replace Achievement Image / Certificate (JPG, JPEG, PNG, or PDF)',
      allowPdf: true,
      optional: false,
      errorEl,
    });
  } else if (type === 'project') {
    const existing =
      mode === 'edit' ? portfolioState.projects.find((p) => p.id === id) : null;

    addFormField(bodyEl, {
      id: 'projTitleInput',
      label: 'Project Title',
      value: existing?.title || '',
      required: true,
    });
    addFormField(bodyEl, {
      id: 'projCategoryInput',
      label: 'Domain / Category',
      value: existing?.category || '',
      placeholder: 'e.g. Applied AI · Campus Transit',
    });
    addFormField(bodyEl, {
      id: 'projTechInput',
      label: 'Technologies Used',
      value: existing?.technologies || '',
      placeholder: 'e.g. Python, HTML, CSS, SQL',
    });
    addFormField(bodyEl, {
      id: 'projDescInput',
      label: 'Project Description',
      type: 'textarea',
      value: existing?.description || '',
      rows: 3,
      required: true,
    });
    addFormField(bodyEl, {
      id: 'projGithubInput',
      label: 'GitHub Repository URL (Optional)',
      type: 'url',
      value: existing?.githubUrl || '',
      placeholder: 'https://github.com/...',
    });
    addFormField(bodyEl, {
      id: 'projDemoInput',
      label: 'Live Demo URL (Optional)',
      type: 'url',
      value: existing?.demoUrl || '',
      placeholder: 'https://...',
    });

    appendSingleFileControl(bodyEl, {
      existing,
      label: 'Project Screenshot (Optional · JPG, JPEG, PNG)',
      allowPdf: false,
      optional: true,
      errorEl,
    });
  } else if (type === 'experience') {
    const existing =
      mode === 'edit' ? portfolioState.experiences.find((e) => e.id === id) : null;

    addFormField(bodyEl, {
      id: 'expRoleInput',
      label: 'Role / Program Title',
      value: existing?.role || '',
      required: true,
    });
    addFormField(bodyEl, {
      id: 'expCompanyInput',
      label: 'Company / Organization',
      value: existing?.company || '',
      required: true,
    });
    addFormField(bodyEl, {
      id: 'expPeriodInput',
      label: 'Duration / Date',
      value: existing?.period || '',
      placeholder: 'e.g. June 2026 – July 2026',
    });
    addFormField(bodyEl, {
      id: 'expTypeInput',
      label: 'Experience Type',
      value: existing?.type || '',
      placeholder: 'e.g. Internship, Job Simulation, Industry Experience',
    });
    addFormField(bodyEl, {
      id: 'expOutcomesInput',
      label: 'Key Responsibilities & Learning Outcomes',
      type: 'textarea',
      value: existing?.outcomes || '',
      rows: 3,
    });

    appendSingleFileControl(bodyEl, {
      existing,
      label: 'Internship Certificate / Letter (Optional · JPG, JPEG, PNG, or PDF)',
      allowPdf: true,
      optional: true,
      errorEl,
    });
  }

  editorModal.show();

  if (focusUpload) {
    window.setTimeout(() => {
      const uploadEl = document.getElementById('singleUploadInput') || document.getElementById('batchUploadInput');
      if (uploadEl) uploadEl.focus();
    }, 260);
  }
}

function appendSingleFileControl(parent, { existing, label, allowPdf, optional, errorEl }) {
  const group = createEl('div', 'mb-2');
  const lbl = createEl('label', 'form-label fw-semibold small text-navy', label);
  lbl.htmlFor = 'singleUploadInput';
  const input = createEl('input', 'form-control');
  input.type = 'file';
  input.id = 'singleUploadInput';
  input.accept = allowPdf
    ? '.jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf'
    : '.jpg,.jpeg,.png,image/jpeg,image/png';

  const previewBox = createEl('div');
  if (existing && existing.fileData) {
    renderSinglePreviewBox(previewBox, existing);
  }

  if (optional && existing && existing.fileData) {
    const clearBtn = createEl('button', 'btn btn-card-danger mt-2 d-inline-flex', 'Remove Existing Attachment');
    clearBtn.type = 'button';
    clearBtn.addEventListener('click', () => {
      pendingSingleFile = null;
      removeSingleFileFlag = true;
      previewBox.innerHTML = '';
      clearBtn.classList.add('d-none');
    });
    group.append(lbl, input, previewBox, clearBtn);
  } else {
    group.append(lbl, input, previewBox);
  }

  input.addEventListener('change', async () => {
    const file = input.files?.[0];
    if (!file) return;
    if (!isSupportedUpload(file, allowPdf)) {
      if (errorEl) {
        errorEl.textContent = allowPdf
          ? 'Please select a JPG, JPEG, PNG, or PDF file.'
          : 'Please select a JPG, JPEG, or PNG image.';
      }
      return;
    }
    if (errorEl) errorEl.textContent = '';
    removeSingleFileFlag = false;
    pendingSingleFile = await readFileAsDataUrl(file);
    renderSinglePreviewBox(previewBox, pendingSingleFile);
  });

  parent.appendChild(group);
}

async function handleEditorSubmit(event) {
  event.preventDefault();
  if (!portfolioState || !currentEditorContext) return;

  const { mode, type, id } = currentEditorContext;
  const errorEl = document.getElementById('editorFormError');
  const setError = (msg) => {
    if (errorEl) errorEl.textContent = msg;
  };
  setError('');

  const val = (inputId) => {
    const el = document.getElementById(inputId);
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) {
      return el.value.trim();
    }
    return '';
  };

  if (type === 'profile-photo') {
    if (!pendingSingleFile) {
      setError('Please select a JPG, JPEG, or PNG image to update your profile photo.');
      return;
    }
    portfolioState.profile.photo = pendingSingleFile.fileData;
  } else if (type === 'skill') {
    const name = val('skillNameInput');
    const category = val('skillCategorySelect') || 'programming';
    const description = val('skillDescInput');
    if (!name) {
      setError('Please enter a skill name.');
      return;
    }
    if (mode === 'add') {
      portfolioState.skills.push({
        id: generateId('skill'),
        name,
        category,
        categoryLabel: SKILL_CATEGORY_LABELS[category] || 'Skill',
        description,
      });
    } else {
      const target = portfolioState.skills.find((s) => s.id === id);
      if (target) {
        target.name = name;
        target.category = category;
        target.categoryLabel = SKILL_CATEGORY_LABELS[category] || 'Skill';
        target.description = description;
      }
    }
  } else if (type === 'certification' && mode === 'add') {
    if (!pendingBatchFiles.length) {
      setError('Please choose one or more certificate files (JPG, JPEG, PNG, or PDF).');
      return;
    }
    const newCerts = pendingBatchFiles.map((item) => ({
      id: generateId('cert'),
      title: (item.title || '').trim() || 'Certificate',
      organization: (item.organization || '').trim() || 'Issuing Organization',
      date: (item.date || '').trim() || 'Completed',
      credentialInfo: (item.description || '').trim(),
      fileData: item.fileData,
      fileType: item.fileType,
      fileName: item.fileName,
    }));
    portfolioState.certifications.unshift(...newCerts);
  } else if (type === 'certification' && mode === 'edit') {
    const target = portfolioState.certifications.find((c) => c.id === id);
    if (!target) return;
    const title = val('certTitleInput');
    const organization = val('certOrgInput');
    if (!title || !organization) {
      setError('Certificate title and issuing organization are required.');
      return;
    }
    target.title = title;
    target.organization = organization;
    target.date = val('certDateInput');
    target.credentialInfo = val('certInfoInput');
    if (pendingSingleFile) {
      target.fileData = pendingSingleFile.fileData;
      target.fileType = pendingSingleFile.fileType;
      target.fileName = pendingSingleFile.fileName;
    }
  } else if (type === 'achievement' && mode === 'add') {
    if (!pendingBatchFiles.length) {
      setError('Please choose one or more achievement images or PDFs.');
      return;
    }
    const newAchs = pendingBatchFiles.map((item) => ({
      id: generateId('ach'),
      title: (item.title || '').trim() || 'Achievement',
      eventName: (item.eventName || '').trim() || 'Event / Competition',
      organization: (item.organization || '').trim() || 'Organizing Body',
      date: (item.date || '').trim(),
      description: (item.description || '').trim(),
      fileData: item.fileData,
      fileType: item.fileType,
      fileName: item.fileName,
    }));
    portfolioState.achievements.unshift(...newAchs);
  } else if (type === 'achievement' && mode === 'edit') {
    const target = portfolioState.achievements.find((a) => a.id === id);
    if (!target) return;
    const title = val('achTitleInput');
    const eventName = val('achEventInput');
    if (!title || !eventName) {
      setError('Achievement title and event name are required.');
      return;
    }
    target.title = title;
    target.eventName = eventName;
    target.organization = val('achOrgInput');
    target.date = val('achDateInput');
    target.description = val('achDescInput');
    if (pendingSingleFile) {
      target.fileData = pendingSingleFile.fileData;
      target.fileType = pendingSingleFile.fileType;
      target.fileName = pendingSingleFile.fileName;
    }
  } else if (type === 'project') {
    const title = val('projTitleInput');
    const description = val('projDescInput');
    if (!title || !description) {
      setError('Project title and description are required.');
      return;
    }
    const payload = {
      title,
      category: val('projCategoryInput') || 'Project',
      technologies: val('projTechInput'),
      description,
      githubUrl: val('projGithubInput'),
      demoUrl: val('projDemoInput'),
    };
    if (mode === 'add') {
      portfolioState.projects.unshift({
        id: generateId('proj'),
        ...payload,
        fileData: pendingSingleFile ? pendingSingleFile.fileData : '',
        fileType: pendingSingleFile ? pendingSingleFile.fileType : '',
        fileName: pendingSingleFile ? pendingSingleFile.fileName : '',
      });
    } else {
      const target = portfolioState.projects.find((p) => p.id === id);
      if (target) {
        Object.assign(target, payload);
        if (pendingSingleFile) {
          target.fileData = pendingSingleFile.fileData;
          target.fileType = pendingSingleFile.fileType;
          target.fileName = pendingSingleFile.fileName;
        } else if (removeSingleFileFlag) {
          target.fileData = '';
          target.fileType = '';
          target.fileName = '';
        }
      }
    }
  } else if (type === 'experience') {
    const role = val('expRoleInput');
    const company = val('expCompanyInput');
    if (!role || !company) {
      setError('Role and company/organization are required.');
      return;
    }
    const payload = {
      role,
      company,
      period: val('expPeriodInput'),
      type: val('expTypeInput'),
      outcomes: val('expOutcomesInput'),
    };
    if (mode === 'add') {
      portfolioState.experiences.unshift({
        id: generateId('exp'),
        ...payload,
        fileData: pendingSingleFile ? pendingSingleFile.fileData : '',
        fileType: pendingSingleFile ? pendingSingleFile.fileType : '',
        fileName: pendingSingleFile ? pendingSingleFile.fileName : '',
      });
    } else {
      const target = portfolioState.experiences.find((e) => e.id === id);
      if (target) {
        Object.assign(target, payload);
        if (pendingSingleFile) {
          target.fileData = pendingSingleFile.fileData;
          target.fileType = pendingSingleFile.fileType;
          target.fileName = pendingSingleFile.fileName;
        } else if (removeSingleFileFlag) {
          target.fileData = '';
          target.fileType = '';
          target.fileName = '';
        }
      }
    }
  }

  await savePortfolioState(portfolioState);
  renderAll();
  editorModal?.hide();
}

function setEditMode(enabled) {
  isEditMode = enabled;
  document.body.classList.toggle('is-editing', enabled);
  const toolbar = document.getElementById('manageToolbar');
  const toggleBtn = document.getElementById('toggleEditModeBtn');
  if (toolbar) toolbar.classList.toggle('d-none', !enabled);
  if (toggleBtn) toggleBtn.setAttribute('aria-pressed', enabled ? 'true' : 'false');
}

function initMobileNavAutoClose() {
  const collapseEl = document.getElementById('primaryNavCollapse');
  if (!collapseEl) return;

  const navLinks = collapseEl.querySelectorAll('a.nav-link, .header-cta-wrap a');
  navLinks.forEach((link) => {
    link.addEventListener('click', () => {
      if (window.innerWidth < 992 && collapseEl.classList.contains('show')) {
        const bsCollapse = Collapse.getOrCreateInstance(collapseEl);
        bsCollapse.hide();
      }
    });
  });
}

function initActiveNavOnScroll() {
  const navLinks = Array.from(document.querySelectorAll('.nav-text-link'));
  const sections = navLinks
    .map((link) => {
      const href = link.getAttribute('href');
      if (!href || !href.startsWith('#')) return null;
      return document.querySelector(href);
    })
    .filter((section) => section !== null);

  if (!sections.length) return;

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          const targetId = `#${entry.target.id}`;
          navLinks.forEach((link) => {
            link.classList.toggle('active', link.getAttribute('href') === targetId);
          });
        }
      });
    },
    { rootMargin: '-30% 0px -55% 0px', threshold: 0 }
  );

  sections.forEach((section) => observer.observe(section));
}

function initSkillFilter() {
  const filterButtons = Array.from(document.querySelectorAll('[data-skill-filter]'));
  filterButtons.forEach((button) => {
    button.addEventListener('click', () => {
      activeSkillFilter = button.getAttribute('data-skill-filter') || 'all';
      filterButtons.forEach((btn) => {
        const isActive = btn === button;
        btn.classList.toggle('active', isActive);
        btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
      });
      renderSkills();
    });
  });
}

function initCopyEmail() {
  const copyBtn = document.getElementById('copyEmailBtn');
  const labelEl = document.getElementById('copyEmailLabel');
  if (!copyBtn || !labelEl) return;

  /** @type {number | null} */
  let resetTimer = null;

  copyBtn.addEventListener('click', async () => {
    const email = copyBtn.getAttribute('data-email');
    if (!email) return;

    try {
      await navigator.clipboard.writeText(email);
      labelEl.textContent = 'Copied';
      if (resetTimer) window.clearTimeout(resetTimer);
      resetTimer = window.setTimeout(() => {
        labelEl.textContent = 'Copy';
      }, 2000);
    } catch {
      labelEl.textContent = email;
    }
  });
}

function initScrollReveal() {
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const targets = document.querySelectorAll('.reveal-on-scroll');
  if (!targets.length || prefersReducedMotion) return;

  document.documentElement.classList.add('reveal-ready');
  const observer = new IntersectionObserver(
    (entries, obs) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          obs.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.1, rootMargin: '0px 0px -24px 0px' }
  );

  targets.forEach((el) => observer.observe(el));
}

document.addEventListener('DOMContentLoaded', async () => {
  const yearEl = document.getElementById('currentYear');
  if (yearEl) yearEl.textContent = String(new Date().getFullYear());

  const lightboxEl = document.getElementById('mediaLightboxModal');
  if (lightboxEl) lightboxModal = new Modal(lightboxEl);

  const editorEl = document.getElementById('portfolioEditorModal');
  if (editorEl) editorModal = new Modal(editorEl);

  portfolioState = await loadPortfolioState();
  renderAll();

  initMobileNavAutoClose();
  initActiveNavOnScroll();
  initSkillFilter();
  initCopyEmail();
  initScrollReveal();

  const toggleBtn = document.getElementById('toggleEditModeBtn');
  const exitBtn = document.getElementById('exitEditModeBtn');
  const resetBtn = document.getElementById('resetPortfolioBtn');
  const editPhotoBtn = document.getElementById('editProfilePhotoBtn');
  const editorForm = document.getElementById('portfolioEditorForm');

  if (toggleBtn) {
    toggleBtn.addEventListener('click', () => setEditMode(!isEditMode));
  }
  if (exitBtn) {
    exitBtn.addEventListener('click', () => setEditMode(false));
  }
  if (resetBtn) {
    resetBtn.addEventListener('click', async () => {
      portfolioState = await resetPortfolioState();
      renderAll();
    });
  }
  if (editPhotoBtn) {
    editPhotoBtn.addEventListener('click', () => openEditorModal('edit', 'profile-photo'));
  }

  document.querySelectorAll('[data-add-type]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const addType = btn.getAttribute('data-add-type');
      if (addType) openEditorModal('add', addType);
    });
  });

  if (editorForm) {
    editorForm.addEventListener('submit', handleEditorSubmit);
  }
});
