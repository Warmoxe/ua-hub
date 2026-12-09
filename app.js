const STORAGE_KEY = 'ua_hub_state_v2';
const SESSION_KEY_STORAGE = 'ua_hub_key_v1';

let STUDENT = { program: 'Painel Académico', ectsText: '2026/27' };
let COURSES = {};
let ABSENCES_CONFIG = [];
let WEEKLY_SCHEDULE = [];
let GRADE_CONFIG = {};
let BASE_ASSESSMENTS = [];

function weightedAvg(pairs) {
  let sum = 0;
  let wSum = 0;
  for (const [val, w] of pairs) {
    if (val !== null && val !== undefined && !Number.isNaN(val)) {
      sum += val * w;
      wSum += w;
    }
  }
  return wSum > 0 ? sum / wSum : null;
}

const COMPUTE_FORMULAS = {
  FP(vals) {
    const ctp = weightedAvg([[vals['fp-g-atp1'], 0.15], [vals['fp-g-atp2'], 0.15]]);
    const cpWeighted = weightedAvg([
      [vals['fp-g-api'], 0.10], [vals['fp-g-proj'], 0.05], [vals['fp-g-aa'], 0.05], [vals['fp-g-apf'], 0.50]
    ]);
    const apf = vals['fp-g-apf'];
    const cp = apf !== null && cpWeighted !== null ? Math.max(cpWeighted, apf) : cpWeighted;
    const total = weightedAvg([[ctp, 0.30], [cp, 0.70]]);
    const minOk = (ctp === null || ctp >= 6.5) && (cp === null || cp >= 6.5);
    const breakdown = [];
    if (ctp !== null) breakdown.push(`CTP: ${ctp.toFixed(1)} (mín. 6.5)`);
    if (cp !== null) breakdown.push(`CP: ${cp.toFixed(1)} (mín. 6.5)`);
    return { total, minOk, breakdown };
  },
  AC(vals) {
    const nt = weightedAvg([[vals['ac-g-t1'], 0.50], [vals['ac-g-t2'], 0.50]]);
    const np = weightedAvg([[vals['ac-g-ac'], 0.10], [vals['ac-g-p1'], 0.40], [vals['ac-g-p2'], 0.50]]);
    const total = weightedAvg([[nt, 0.60], [np, 0.40]]);
    const minOk = (nt === null || nt >= 7.0) && (np === null || np >= 7.0);
    const breakdown = [];
    if (nt !== null) breakdown.push(`Teórica (NT): ${nt.toFixed(1)} (mín. 7.0)`);
    if (np !== null) breakdown.push(`Prática (NP): ${np.toFixed(1)} (mín. 7.0)`);
    return { total, minOk, breakdown };
  },
  ALGAA(vals) {
    const total = weightedAvg([[vals['algaa-g-t1'], 0.50], [vals['algaa-g-t2'], 0.50]]);
    return { total, minOk: true, breakdown: [] };
  },
  CIC(vals) {
    const total = weightedAvg([[vals['cic-g-t1'], 0.50], [vals['cic-g-t2'], 0.50]]);
    return { total, minOk: true, breakdown: [] };
  },
  IEI(vals) {
    const np = weightedAvg([[vals['iei-g-p1'], 0.50], [vals['iei-g-p2'], 0.50]]);
    const ntp = vals['iei-g-ntp'];
    const total = weightedAvg([[np, 0.50], [ntp, 0.50]]);
    const minOk = (np === null || np >= 8.0) && (ntp === null || ntp >= 8.0);
    const breakdown = [];
    if (np !== null) breakdown.push(`Prática (NP): ${np.toFixed(1)} (mín. 8.0)`);
    if (ntp !== null) breakdown.push(`Exame (NTP): ${ntp.toFixed(1)} (mín. 8.0)`);
    return { total, minOk, breakdown };
  }
};

const SUN_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></svg>';
const MOON_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';
const CHECK_SVG = '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';
const CHEVRON_SVG = '<svg class="chevron" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>';

const state = {
  unlocked: false,
  view: 'overview',
  course: 'ALL',
  type: 'all',
  hideRecurso: false,
  expandedId: null,
  showCompleted: false,
  calYear: 2027,
  calMonth: 0,
  selectedCalDate: '2027-01-07',
  cmdIndex: 0,
  saved: loadSaved()
};

let clockTimer = null;

function loadSaved() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        done: parsed.done || {},
        custom: parsed.custom || {},
        grades: parsed.grades || {},
        absences: parsed.absences || {},
        theme: parsed.theme || 'dark'
      };
    }
    return { done: {}, custom: {}, grades: {}, absences: {}, theme: 'dark' };
  } catch {
    return { done: {}, custom: {}, grades: {}, absences: {}, theme: 'dark' };
  }
}

function persistSaved() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state.saved)); } catch {}
}

/* WebCrypto AES-256-GCM Decryption */
function b64ToBytes(b64) {
  const bin = atob(b64);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return arr;
}

function bytesToB64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

async function deriveKeyFromPin(pin, saltBytes, iterations) {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: saltBytes, iterations, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    true,
    ['decrypt']
  );
}

async function decryptVaultWithKey(aesKey) {
  const vault = window.UA_VAULT;
  const iv = b64ToBytes(vault.iv);
  const ct = b64ToBytes(vault.ct);
  const plainBuf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, aesKey, ct);
  return JSON.parse(new TextDecoder().decode(plainBuf));
}

function hydrateData(data) {
  STUDENT = data.student;
  COURSES = data.courses;
  ABSENCES_CONFIG = data.absences;
  WEEKLY_SCHEDULE = data.weeklySchedule;
  BASE_ASSESSMENTS = data.assessments;
  GRADE_CONFIG = {};
  for (const [k, v] of Object.entries(data.grades)) {
    GRADE_CONFIG[k] = {
      ...v,
      compute: COMPUTE_FORMULAS[k]
    };
  }
  document.getElementById('workspaceProgram').textContent = STUDENT.program;
  document.getElementById('workspaceSub').textContent = STUDENT.ectsText;
  const syncEl = document.getElementById('footerSyncText');
  if (syncEl && STUDENT.lastSync) {
    syncEl.textContent = `Sincronizado em ${STUDENT.lastSync} · AES-256 · Disponível offline (PWA).`;
  }
}

function enterDashboard(data) {
  hydrateData(data);
  state.unlocked = true;
  document.getElementById('lockScreen').hidden = true;
  document.getElementById('appLayout').hidden = false;
  renderAll();
  if (!clockTimer) {
    clockTimer = setInterval(() => {
      if (state.unlocked) updateLiveClocks(getMergedAssessments());
    }, 1000);
  }
}

async function tryAutoUnlock() {
  const cachedRaw = localStorage.getItem(SESSION_KEY_STORAGE) || sessionStorage.getItem(SESSION_KEY_STORAGE);
  if (!cachedRaw || !window.crypto?.subtle || !window.UA_VAULT) return false;
  try {
    const rawBytes = b64ToBytes(cachedRaw);
    const key = await crypto.subtle.importKey('raw', rawBytes, { name: 'AES-GCM' }, false, ['decrypt']);
    const data = await decryptVaultWithKey(key);
    enterDashboard(data);
    return true;
  } catch {
    localStorage.removeItem(SESSION_KEY_STORAGE);
    sessionStorage.removeItem(SESSION_KEY_STORAGE);
    return false;
  }
}

function lockSession() {
  localStorage.removeItem(SESSION_KEY_STORAGE);
  sessionStorage.removeItem(SESSION_KEY_STORAGE);
  state.unlocked = false;
  document.getElementById('appLayout').hidden = true;
  document.getElementById('lockScreen').hidden = false;
  document.getElementById('pinInput').value = '';
  document.getElementById('pinInput').focus();
}

function formatShortDay(isoDate) {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('pt-PT', { day: '2-digit', month: 'short' }).replace('.', '');
}

function getMergedAssessments() {
  const todayIso = new Date().toISOString().slice(0, 10);
  return BASE_ASSESSMENTS.map((item) => {
    const custom = state.saved.custom?.[item.id] || {};
    const date = custom.date !== undefined ? custom.date : item.date;
    const time = custom.time !== undefined ? custom.time : item.time;
    const location = custom.location ? custom.location : item.location;
    const personalNote = custom.note || '';
    const hasCustomDate = Boolean(custom.date);
    const done = state.saved.done?.[item.id] !== undefined
      ? Boolean(state.saved.done[item.id])
      : Boolean(item.defaultDone);
    const isToday = Boolean(date && date === todayIso);

    return {
      ...item,
      date,
      time,
      location,
      personalNote,
      isToday,
      shortDay: hasCustomDate ? formatShortDay(date) : item.shortDay,
      shortSub: hasCustomDate ? (time || item.shortSub) : item.shortSub,
      done
    };
  });
}

function getAbsenceCount(absItem) {
  const override = state.saved.absences?.[absItem.id];
  return override !== undefined ? override : absItem.absences;
}

function getDateObj(item) {
  if (!item.date) return null;
  const [y, m, d] = item.date.split('-').map(Number);
  if (item.time) {
    const [hh, mm] = item.time.split(':').map(Number);
    return new Date(y, m - 1, d, hh, mm, 0);
  }
  return new Date(y, m - 1, d, 23, 59, 0);
}

function formatCountdown(dt) {
  if (!dt) return null;
  const diff = dt.getTime() - Date.now();
  if (diff <= 0) return { label: 'Prazo atingido', urgent: true, clock: '00:00:00' };
  const secs = Math.floor(diff / 1000);
  const days = Math.floor(secs / 86400);
  const hours = Math.floor((secs % 86400) / 3600);
  const mins = Math.floor((secs % 3600) / 60);
  const remSecs = secs % 60;
  const pad = (n) => String(n).padStart(2, '0');
  const clock = days > 0 ? `${days}d ${pad(hours)}:${pad(mins)}:${pad(remSecs)}` : `${pad(hours)}:${pad(mins)}:${pad(remSecs)}`;
  if (days === 0) return { label: `em ${hours}h ${mins}m`, urgent: true, clock };
  if (days <= 3) return { label: `em ${days}d ${hours}h`, urgent: true, clock };
  return { label: `em ${days}d`, urgent: false, clock };
}

function getCourseGradeValues(courseKey) {
  const cfg = GRADE_CONFIG[courseKey];
  const vals = {};
  for (const item of cfg.items) {
    const saved = state.saved.grades?.[item.id];
    vals[item.id] = saved !== undefined && saved !== '' ? Number(saved) : item.value;
  }
  return vals;
}

function computeOverallAverage() {
  const totals = [];
  for (const key of Object.keys(GRADE_CONFIG)) {
    const res = GRADE_CONFIG[key].compute(getCourseGradeValues(key));
    if (res.total !== null) totals.push(res.total);
  }
  return totals.length ? totals.reduce((a, b) => a + b, 0) / totals.length : null;
}

function filterItems(items) {
  return items.filter((item) => {
    if (state.course !== 'ALL' && item.course !== state.course) return false;
    if (state.type === 'projeto' && item.category !== 'projeto') return false;
    if (state.type === 'teste_exame' && item.category === 'projeto') return false;
    if (state.hideRecurso && item.category === 'recurso') return false;
    return true;
  });
}

function escapeHtml(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function switchView(view, course = null) {
  state.view = view;
  if (course !== null) state.course = course;
  document.querySelectorAll('.nav-item').forEach((b) => {
    b.classList.toggle('active', b.dataset.view === view);
  });
  document.querySelectorAll('.mob-tab').forEach((b) => {
    b.classList.toggle('active', b.dataset.view === view);
  });
  closeMobileSidebar();
  renderAll();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

/* .ics Calendar Export */
function exportIcsFile() {
  const items = getMergedAssessments().filter((i) => !i.done && i.date && (!state.hideRecurso || i.category !== 'recurso'));
  const pad = (n) => String(n).padStart(2, '0');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//UA Academic Hub//PT',
    'CALSCALE:GREGORIAN',
    'X-WR-CALNAME:Exames & Avaliações UA'
  ];

  items.forEach((it) => {
    const c = COURSES[it.course];
    const [y, m, d] = it.date.split('-').map(Number);
    const [hh, mm] = (it.time || '09:00').split(':').map(Number);
    const startStr = `${y}${pad(m)}${pad(d)}T${pad(hh)}${pad(mm)}00`;
    const endHour = Math.min(23, hh + 2);
    const endStr = `${y}${pad(m)}${pad(d)}T${pad(endHour)}${pad(mm)}00`;
    const desc = `${c.code} - ${c.name}\\nPeso: ${it.weight}\\nPolítica IA: ${it.aiPolicy || ''}\\n${it.notes}`.replace(/\r?\n/g, '\\n');

    lines.push(
      'BEGIN:VEVENT',
      `UID:${it.id}-2026@uahub.local`,
      'DTSTAMP:20261208T120000Z',
      `DTSTART:${startStr}`,
      `DTEND:${endStr}`,
      `SUMMARY:[${c.short}] ${it.title}`,
      `LOCATION:${it.location}`,
      `DESCRIPTION:${desc}`,
      'END:VEVENT'
    );
  });

  lines.push('END:VCALENDAR');
  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'exames-ua-2026-2027.ics';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function renderSidebar(allItems) {
  const pendingAll = allItems.filter((i) => !i.done && (!state.hideRecurso || i.category !== 'recurso')).length;
  document.getElementById('navCountAll').textContent = pendingAll;
  const avg = computeOverallAverage();
  document.getElementById('navAvgGrade').textContent = avg !== null ? avg.toFixed(1) : '—';

  const mandatoryFaltas = ABSENCES_CONFIG.filter((a) => a.mandatory).reduce((sum, a) => sum + getAbsenceCount(a), 0);
  const totalFaltas = ABSENCES_CONFIG.reduce((sum, a) => sum + getAbsenceCount(a), 0);
  document.getElementById('navAbsencesBadge').textContent = `${mandatoryFaltas}/${totalFaltas}`;

  const courseList = document.getElementById('courseList');
  const rows = [
    `<button class="course-nav-item ${state.course === 'ALL' ? 'active' : ''}" data-course="ALL">
      <span class="course-dot" style="background:var(--text-muted)"></span>
      <span class="course-nav-name">Todas as UCs</span>
      <span class="nav-count mono">30 ECTS</span>
    </button>`
  ];
  Object.entries(COURSES).forEach(([key, c]) => {
    const count = allItems.filter((i) => i.course === key && !i.done && i.category !== 'recurso').length;
    rows.push(`
      <button class="course-nav-item ${state.course === key ? 'active' : ''}" data-course="${key}">
        <span class="course-dot" style="background:${c.color}"></span>
        <span class="course-nav-name">${c.short} · ${c.name}</span>
        <span class="nav-count mono">${count}</span>
      </button>
    `);
  });
  courseList.innerHTML = rows.join('');
  courseList.querySelectorAll('.course-nav-item').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.course = btn.dataset.course;
      closeMobileSidebar();
      renderAll();
    });
  });

  updateLiveClocks(allItems);
}

function updateLiveClocks(allItems) {
  const next = allItems
    .filter((i) => !i.done && i.date)
    .map((i) => ({ item: i, dt: getDateObj(i) }))
    .filter((x) => x.dt && x.dt.getTime() > Date.now())
    .sort((a, b) => a.dt - b.dt)[0]
    || allItems
      .filter((i) => !i.done && i.date)
      .map((i) => ({ item: i, dt: getDateObj(i) }))
      .filter((x) => x.dt)
      .sort((a, b) => a.dt - b.dt)[0];

  if (next) {
    const cd = formatCountdown(next.dt);
    document.getElementById('nextTitle').textContent = `${COURSES[next.item.course].short} · ${next.item.title}`;
    document.getElementById('nextTime').textContent = `${next.item.shortDay}${next.item.time ? ' ' + next.item.time : ''} · ${cd ? cd.label : ''}`;
    const heroClock = document.getElementById('heroCountdownClock');
    if (heroClock && cd) heroClock.textContent = cd.clock;
  } else {
    document.getElementById('nextTitle').textContent = 'Sem prazos pendentes';
    document.getElementById('nextTime').textContent = 'Tudo concluído';
  }
}

function renderHeader() {
  const titles = {
    overview: 'Visão Geral',
    timeline: 'Cronologia Oficial',
    courses: 'Unidades Curriculares',
    calendar: 'Calendário de Exames',
    grades: 'Notas & Simulador',
    absences: 'Assiduidade & Faltas',
    schedule: 'Horário & Apoio (OT)'
  };
  const courseSuffix = state.course !== 'ALL' ? ` · ${COURSES[state.course].short}` : '';
  document.getElementById('pageTitle').textContent = titles[state.view] + courseSuffix;
  document.getElementById('breadcrumb').textContent =
    state.course !== 'ALL'
      ? `${COURSES[state.course].code} · Turmas: ${COURSES[state.course].turmas} · ${COURSES[state.course].regime}`
      : 'Universidade de Aveiro · LEI 2026/27 · 5 UCs em Avaliação Discreta';

  const showFilters = state.view === 'timeline' || state.view === 'courses' || state.view === 'calendar';
  document.getElementById('headerControls').style.display = showFilters ? 'flex' : 'none';
}

function renderActionStrip(allItems) {
  const strip = document.getElementById('actionStrip');
  if (state.view === 'overview' || state.view === 'grades' || state.view === 'schedule') {
    strip.innerHTML = '';
    return;
  }
  const blocks = [];

  if (state.view === 'absences') {
    blocks.push(`
      <div class="strip-item strip-amber">
        <div class="strip-left">
          <span class="strip-dot"></span>
          <span><strong>Falta registada em 07/12/2026 em IEI (TP2):</strong> justificável no PACO até 5 dias úteis. Em <strong>AC (P3)</strong> tens 1 falta (margem restante estimada: +1 falta).</span>
        </div>
        <div class="strip-actions">
          <a class="mini-link" href="https://paco2.ua.pt/" target="_blank" rel="noopener">Abrir PACO ↗</a>
        </div>
      </div>
    `);
    strip.innerHTML = blocks.join('');
    return;
  }

  const todayPending = allItems.filter((i) => i.isToday && !i.done);
  const pares = allItems.find((i) => i.id === 'fp-pares' && !i.done);
  const atp2 = allItems.find((i) => i.id === 'fp-atp2' && !i.done && !i.slotConfirmed && !state.saved.custom?.['fp-atp2']?.date);

  if (todayPending.length > 0) {
    blocks.push(`
      <div class="strip-item strip-danger">
        <div class="strip-left">
          <span class="strip-dot"></span>
          <span><strong>Para hoje:</strong> ${todayPending.map((t) => `${COURSES[t.course].short} · ${t.title}`).join(' · ')}</span>
        </div>
      </div>
    `);
  }

  if (pares) {
    blocks.push(`
      <div class="strip-item strip-amber">
        <div class="strip-left">
          <span class="strip-dot"></span>
          <span><strong>Próxima entrega (${pares.shortDay} · ${pares.shortSub}):</strong> ${pares.title}.</span>
        </div>
        <div class="strip-actions">
          <a class="mini-link" href="${pares.links[0].url}" target="_blank" rel="noopener">Avaliar ↗</a>
          ${pares.links[1] ? `<a class="mini-link" href="${pares.links[1].url}" target="_blank" rel="noopener">${pares.links[1].label} ↗</a>` : ''}
        </div>
      </div>
    `);
  }

  if (atp2) {
    blocks.push(`
      <div class="strip-item strip-amber">
        <div class="strip-left">
          <span class="strip-dot"></span>
          <span><strong>Ação pendente:</strong> Escolher turno/sala da Prova ATP2 (FP).</span>
        </div>
        <div class="strip-actions">
          <a class="mini-link" href="https://elearning.ua.pt/mod/choice/view.php?id=482225" target="_blank" rel="noopener">Escolher no Moodle ↗</a>
        </div>
      </div>
    `);
  }

  strip.innerHTML = blocks.join('');
}

function renderOverview(allItems) {
  const scoped = state.course === 'ALL' ? allItems : allItems.filter((i) => i.course === state.course);
  const nextFuture = scoped
    .filter((i) => !i.done && i.date)
    .map((i) => ({ item: i, dt: getDateObj(i) }))
    .filter((x) => x.dt && x.dt.getTime() > Date.now())
    .sort((a, b) => a.dt - b.dt)[0];

  const next = nextFuture || scoped
    .filter((i) => !i.done && i.date)
    .map((i) => ({ item: i, dt: getDateObj(i) }))
    .filter((x) => x.dt)
    .sort((a, b) => a.dt - b.dt)[0];

  const decQuickItems = allItems.filter((i) => (i.period === 'today' || i.period === 'december') && !i.done).slice(0, 3);
  const nextCd = next ? formatCountdown(next.dt) : null;

  const avg = computeOverallAverage();
  const radius = 40;
  const circ = 2 * Math.PI * radius;
  const pct = avg !== null ? Math.min(1, Math.max(0, avg / 20)) : 0;
  const offset = circ * (1 - pct);

  const janExams = allItems.filter((i) => i.period === 'normal');
  const upcoming = scoped.filter((i) => !i.done && i.category !== 'recurso').slice(0, 7);
  const mandatoryFaltas = ABSENCES_CONFIG.filter((a) => a.mandatory).reduce((s, a) => s + getAbsenceCount(a), 0);
  const totalPublishedGrades = Object.values(GRADE_CONFIG).reduce(
    (s, cfg) => s + cfg.items.filter((it) => it.value !== null).length,
    0
  );

  const chartRows = Object.entries(COURSES).map(([key, c]) => {
    const res = GRADE_CONFIG[key].compute(getCourseGradeValues(key));
    const widthPct = res.total !== null ? Math.min(100, Math.max(0, (res.total / 20) * 100)) : 0;
    return `
      <div class="chart-row" data-jump-grade="${key}" title="Abrir simulador de ${c.name}">
        <div class="chart-uc"><span class="course-dot" style="background:${c.color}"></span>${c.short}</div>
        <div class="chart-track">
          <div class="chart-pass-line" title="Mínimo aprovação (9.5)"></div>
          <div class="chart-fill" style="width:${widthPct}%;background:${c.color}"></div>
        </div>
        <div class="chart-val mono ${res.total === null ? 'empty' : ''}">${res.total !== null ? res.total.toFixed(1) : '—'}</div>
      </div>
    `;
  }).join('');

  return `
    <section class="bento-top">
      <article class="bento-card hero-urgent">
        <div class="bento-head">
          <span class="bento-label">Foco imediato</span>
          <span class="mono" style="font-size:0.72rem;color:var(--danger)">${next ? next.item.shortDay : 'Concluído'}</span>
        </div>
        <div class="countdown-clock mono" id="heroCountdownClock">${nextCd ? nextCd.clock : '—'}</div>
        <div class="countdown-sub">${next ? `Até ${COURSES[next.item.course].short} · ${next.item.title}` : 'Sem entregas urgentes pendentes'}</div>
        <div class="today-mini-list">
          ${decQuickItems.map((it) => `
            <div class="today-mini-row">
              <div class="today-mini-left">
                <button class="check-btn ${it.done ? 'checked' : ''}" data-action="toggle-done" data-id="${it.id}" aria-label="Concluir">${it.done ? CHECK_SVG : ''}</button>
                <span class="today-mini-title">${COURSES[it.course].short} · ${it.title}</span>
              </div>
              <div style="display:flex;align-items:center;gap:8px">
                <span class="today-mini-time mono">${it.shortDay}</span>
                <a class="mini-link" href="${it.links[0].url}" target="_blank" rel="noopener">Abrir ↗</a>
              </div>
            </div>
          `).join('')}
        </div>
      </article>

      <article class="bento-card">
        <div class="bento-head">
          <span class="bento-label">Média &amp; Assiduidade</span>
          <button class="bento-action-link" data-jump-view="grades">Simulador →</button>
        </div>
        <div class="gauge-wrap">
          <svg class="gauge-svg" viewBox="0 0 96 96">
            <circle class="gauge-track" cx="48" cy="48" r="${radius}"></circle>
            <circle class="gauge-progress" cx="48" cy="48" r="${radius}" stroke-dasharray="${circ}" stroke-dashoffset="${offset}"></circle>
            <text x="48" y="48" text-anchor="middle" dominant-baseline="central" class="gauge-value">${avg !== null ? avg.toFixed(1) : '—'}</text>
            <text x="48" y="64" text-anchor="middle" class="gauge-denom">/ 20.0</text>
          </svg>
          <div class="gauge-meta">
            <div class="gauge-stat-row"><span>Regime</span><strong>Discreta (5/5)</strong></div>
            <div class="gauge-stat-row"><span>Notas lançadas</span><strong class="mono">${totalPublishedGrades}</strong></div>
            <div class="gauge-stat-row">
              <span>Faltas c/ limite</span>
              <strong class="mono" style="color:var(--green);cursor:pointer" data-jump-view="absences">${mandatoryFaltas} (Segura) →</strong>
            </div>
          </div>
        </div>
      </article>

      <article class="bento-card">
        <div class="bento-head">
          <span class="bento-label">Época Normal · PACO</span>
          <button class="bento-action-link" data-jump-view="calendar">Jan 2027 →</button>
        </div>
        <div class="exam-mini-strip">
          ${janExams.map((ex) => {
            const c = COURSES[ex.course];
            return `
              <div class="exam-mini-pill">
                <span class="exam-mini-left"><span class="course-dot" style="background:${c.color}"></span>${c.short}</span>
                <span class="exam-mini-date mono">${ex.shortDay} · ${ex.time}</span>
              </div>
            `;
          }).join('')}
        </div>
      </article>
    </section>

    <section class="bento-bottom">
      <article class="bento-card" style="padding:0;overflow:hidden">
        <div class="bento-head" style="padding:16px 18px 12px;margin:0;border-bottom:1px solid var(--border)">
          <span class="bento-label">Próximas Entregas &amp; Exames (100% datas oficiais)</span>
          <button class="bento-action-link" data-jump-view="timeline">Ver todas →</button>
        </div>
        <div>
          ${upcoming.length ? upcoming.map((i) => buildRow(i, false)).join('') : '<div style="padding:32px;text-align:center;color:var(--text-muted)">Tudo concluído!</div>'}
        </div>
      </article>

      <article class="bento-card">
        <div class="bento-head">
          <span class="bento-label">Notas por Disciplina</span>
          <button class="bento-action-link" data-jump-view="grades">Simular →</button>
        </div>
        <div class="chart-bars">${chartRows}</div>
        <div class="chart-footnote">
          <span>Linha tracejada = aprovação (9.5)</span>
          <button class="bento-action-link" data-jump-view="schedule">Ver Horário &amp; OT →</button>
        </div>
      </article>
    </section>
  `;
}

function buildRow(item, hideCourseTag = false) {
  const c = COURSES[item.course];
  const isOpen = state.expandedId === item.id;
  const dt = getDateObj(item);
  const cd = dt && !item.done ? formatCountdown(dt) : null;
  const dayClass = item.isToday && !item.done ? 'is-today' : '';

  const slotsHtml = item.slots
    ? `<div class="slots-list">${item.slots.map((s) => `<div class="slot-pill mono">${s}</div>`).join('')}</div>`
    : '';

  const linksHtml = item.links
    .map((l) => `<a class="mini-link" href="${l.url}" target="_blank" rel="noopener">${l.label} ↗</a>`)
    .join('');

  return `
    <div class="row-item ${item.done ? 'is-done' : ''} ${isOpen ? 'is-open' : ''}">
      <div class="row-main" data-action="expand" data-id="${item.id}">
        <div class="row-date mono">
          <span class="row-date-day ${dayClass}">${item.shortDay}</span>
          <span class="row-date-sub">${item.shortSub}</span>
        </div>
        <button class="check-btn ${item.done ? 'checked' : ''}" data-action="toggle-done" data-id="${item.id}" aria-label="Marcar como concluída">
          ${item.done ? CHECK_SVG : ''}
        </button>
        <div class="row-body">
          <div class="row-title-line">
            ${hideCourseTag ? '' : `<span class="uc-tag"><span class="course-dot" style="background:${c.color}"></span>${c.short}</span>`}
            <span class="row-title">${item.title}</span>
            ${item.aiPolicy ? `<span class="ai-tag mono">${item.aiPolicy}</span>` : ''}
            ${item.prepTag && !item.done ? `<span class="prep-tag">${item.prepTag}</span>` : ''}
            ${item.studyGap && !item.done ? `<span class="gap-tag">${item.studyGap}</span>` : ''}
          </div>
          <div class="row-sub">
            <span>${item.typeLabel}</span><span class="dot-sep">·</span><span>${item.weight}</span><span class="dot-sep">·</span><span>${item.location}</span>
          </div>
        </div>
        <div class="row-right">
          ${cd ? `<span class="countdown-text mono ${cd.urgent ? 'urgent' : ''}">${cd.label}</span>` : ''}
          <button class="row-edit-btn" data-action="edit" data-id="${item.id}">Editar</button>
          ${CHEVRON_SVG}
        </div>
      </div>
      <div class="row-drawer">
        <p class="drawer-notes">${item.notes}</p>
        <div class="drawer-meta">
          <span><strong>UC:</strong> ${c.code} (${c.turmas})</span>
          <span><strong>Peso:</strong> ${item.weight}</span>
          <span><strong>Salas / Local:</strong> ${item.location}</span>
        </div>
        ${item.personalNote ? `<div class="personal-note-box"><strong>Nota pessoal:</strong> ${escapeHtml(item.personalNote)}</div>` : ''}
        ${slotsHtml}
        <div class="drawer-links">
          ${linksHtml}
          <a class="mini-link" href="${c.url}" target="_blank" rel="noopener">Página da UC ↗</a>
        </div>
      </div>
    </div>
  `;
}

function renderTimeline(items) {
  const active = items.filter((i) => !i.done);
  const completed = items.filter((i) => i.done);

  const groups = [
    { key: 'today', label: 'Hoje', filter: (i) => i.isToday },
    { key: 'december', label: 'Dezembro 2026 · Provas, Pares & Defesas', filter: (i) => !i.isToday && i.period === 'december' },
    { key: 'normal', label: 'Época Normal · Janeiro 2027 (Datas e Salas PACO)', filter: (i) => !i.isToday && i.period === 'normal' },
    { key: 'recurso', label: 'Época de Recurso · Jan / Fev 2027 (Datas e Salas PACO)', filter: (i) => !i.isToday && i.period === 'recurso' }
  ];

  const activeHtml = groups
    .map((g) => {
      const list = active.filter(g.filter);
      if (!list.length) return '';
      return `
        <section class="period-group">
          <div class="period-header">
            <span class="period-title">${g.label}</span>
            <span class="period-count mono">${list.length}</span>
          </div>
          <div class="rows-panel">${list.map((i) => buildRow(i, false)).join('')}</div>
        </section>
      `;
    })
    .filter(Boolean)
    .join('');

  const completedHtml = completed.length
    ? `
      <section class="period-group">
        <button class="completed-toggle" id="toggleCompletedBtn" type="button">
          <span>Concluídas (${completed.length})</span>
          <span class="mono" style="font-size:0.73rem">${state.showCompleted ? 'Ocultar ↑' : 'Mostrar ↓'}</span>
        </button>
        ${state.showCompleted ? `<div class="rows-panel completed-wrap">${completed.map((i) => buildRow(i, false)).join('')}</div>` : ''}
      </section>
    `
    : '';

  return (activeHtml + completedHtml) || '<div class="empty-box">Nenhuma avaliação corresponde aos filtros atuais.</div>';
}

function renderCourses(items) {
  const html = Object.entries(COURSES)
    .map(([key, c]) => {
      const list = items.filter((i) => i.course === key);
      if (!list.length && state.course !== 'ALL' && state.course !== key) return '';
      return `
        <section class="course-block">
          <div class="course-block-head">
            <div>
              <div class="course-block-title">
                <span class="course-dot" style="background:${c.color}"></span>
                <h2>${c.name}</h2>
                <span class="course-code-muted mono">${c.code} · ${c.ects} ECTS · Turmas: ${c.turmas}</span>
              </div>
              <div class="course-formula-bar mono">${c.formula}</div>
            </div>
            <a class="mini-link" href="${c.url}" target="_blank" rel="noopener">eLearning ↗</a>
          </div>
          <div class="course-resources-strip">
            <span class="course-resources-label">Recursos &amp; OT:</span>
            ${c.resources.map((r) => `<a class="mini-link" href="${r.url}" target="_blank" rel="noopener">${r.label} ↗</a>`).join('')}
          </div>
          <div>${list.map((i) => buildRow(i, true)).join('')}</div>
        </section>
      `;
    })
    .filter(Boolean)
    .join('');
  return `<div class="courses-stack">${html || '<div class="empty-box">Nenhuma avaliação corresponde aos filtros atuais.</div>'}</div>`;
}

function renderCalendar(items) {
  const year = state.calYear;
  const month = state.calMonth;
  const first = new Date(year, month, 1);
  const last = new Date(year, month + 1, 0);
  const startOffset = (first.getDay() + 6) % 7;
  const totalDays = last.getDate();
  const label = first.toLocaleDateString('pt-PT', { month: 'long', year: 'numeric' });
  const dated = items.filter((i) => i.date);
  const todayIso = new Date().toISOString().slice(0, 10);
  const monthPrefix = `${year}-${String(month + 1).padStart(2, '0')}-`;

  if (!state.selectedCalDate || !state.selectedCalDate.startsWith(monthPrefix)) {
    const firstEventInMonth = dated.find((i) => i.date.startsWith(monthPrefix));
    state.selectedCalDate = firstEventInMonth
      ? firstEventInMonth.date
      : todayIso.startsWith(monthPrefix)
        ? todayIso
        : `${monthPrefix}01`;
  }

  const cells = [];
  for (let i = 0; i < startOffset; i++) cells.push('<div class="cal-day outside"></div>');
  for (let d = 1; d <= totalDays; d++) {
    const iso = `${monthPrefix}${String(d).padStart(2, '0')}`;
    const isToday = iso === todayIso;
    const isSelected = iso === state.selectedCalDate;
    const evs = dated.filter((i) => i.date === iso);
    cells.push(`
      <div class="cal-day ${isToday ? 'is-today' : ''} ${isSelected ? 'is-selected' : ''}" data-cal-day="${iso}">
        <span class="cal-num mono">${d}</span>
        ${evs.map((ev) => `<div class="cal-ev" style="--ev-color:${COURSES[ev.course].color}" title="${ev.time ? ev.time + ' · ' : ''}${ev.title}">${ev.time ? ev.time + ' ' : ''}${COURSES[ev.course].short}</div>`).join('')}
        ${evs.length ? `<div class="cal-dots-mobile">${evs.map((ev) => `<span class="cal-dot-m" style="background:${COURSES[ev.course].color}"></span>`).join('')}</div>` : ''}
      </div>
    `);
  }

  const selectedEvents = dated.filter((i) => i.date === state.selectedCalDate);
  const selectedLabel = formatShortDay(state.selectedCalDate);

  return `
    <div class="cal-shell">
      <div class="cal-bar">
        <h2>${label}</h2>
        <div class="cal-nav">
          <button class="btn btn-subtle" data-cal-jump="2026-11">Dez 26</button>
          <button class="btn btn-subtle" data-cal-jump="2027-0">Jan 27</button>
          <button class="btn btn-subtle" data-cal-jump="2027-1">Fev 27</button>
          <button class="btn btn-subtle" id="prevMonthBtn">←</button>
          <button class="btn btn-subtle" id="nextMonthBtn">→</button>
        </div>
      </div>
      <div class="cal-grid-head"><div>Seg</div><div>Ter</div><div>Qua</div><div>Qui</div><div>Sex</div><div>Sáb</div><div>Dom</div></div>
      <div class="cal-grid">${cells.join('')}</div>
    </div>

    <div class="cal-agenda">
      <div class="cal-agenda-head">
        <span>Eventos em ${selectedLabel}</span>
        <span class="mono">${selectedEvents.length} evento(s)</span>
      </div>
      ${
        selectedEvents.length
          ? selectedEvents.map((ev) => buildRow(ev, false)).join('')
          : '<div style="padding:18px;font-size:0.8rem;color:var(--text-muted);text-align:center">Sem avaliações agendadas neste dia. Toca num dia com marcação para ver detalhes e salas.</div>'
      }
    </div>
  `;
}

function renderGrades() {
  const courseKeys = state.course === 'ALL' ? Object.keys(GRADE_CONFIG) : [state.course];
  const allTotals = [];
  let publishedCount = 0;
  let simulatedCount = 0;

  for (const key of Object.keys(GRADE_CONFIG)) {
    const cfg = GRADE_CONFIG[key];
    const res = cfg.compute(getCourseGradeValues(key));
    if (res.total !== null) allTotals.push(res.total);
    cfg.items.forEach((it) => {
      if (it.value !== null) publishedCount += 1;
      if (state.saved.grades?.[it.id] !== undefined && state.saved.grades[it.id] !== '') simulatedCount += 1;
    });
  }
  const avg = allTotals.length ? allTotals.reduce((a, b) => a + b, 0) / allTotals.length : null;

  const summaryHtml = `
    <section class="summary-grid-3">
      <div class="summary-tile">
        <div class="summary-tile-label">Média atual / projetada</div>
        <div class="summary-tile-value mono">${avg !== null ? `${avg.toFixed(2)} / 20` : '—'}</div>
        <div class="summary-tile-sub">${allTotals.length} de 5 UCs com notas</div>
      </div>
      <div class="summary-tile">
        <div class="summary-tile-label">Notas lançadas (eLearning)</div>
        <div class="summary-tile-value mono">${publishedCount}</div>
        <div class="summary-tile-sub">FP · AC · C-IC · ALGAA</div>
      </div>
      <div class="summary-tile">
        <div class="summary-tile-label">Campos simulados</div>
        <div class="summary-tile-value mono">${simulatedCount}</div>
        <div class="summary-tile-sub">Guardados neste dispositivo</div>
      </div>
    </section>
  `;

  const panelsHtml = courseKeys.map((key) => {
    const c = COURSES[key];
    const cfg = GRADE_CONFIG[key];
    const vals = getCourseGradeValues(key);
    const res = cfg.compute(vals);

    const evaluatedWeight = cfg.items.reduce((sum, it) => (vals[it.id] !== null ? sum + it.weight : sum), 0);
    const earnedPoints = cfg.items.reduce((sum, it) => (vals[it.id] !== null ? sum + vals[it.id] * it.weight : sum), 0);
    const remainingWeight = Math.max(0, 1 - evaluatedWeight);
    let targetHint = '';
    if (remainingWeight > 0.001 && evaluatedWeight > 0) {
      const needed = (9.5 - earnedPoints) / remainingWeight;
      if (needed <= 0) targetHint = 'Aprovação encaminhada pela soma ponderada (respeitar nota mínima)';
      else if (needed <= 20) targetHint = `Precisas de média ${needed.toFixed(1)} nos restantes ${Math.round(remainingWeight * 100)}% para fechar com 9.5`;
      else targetHint = 'Abaixo de 9.5 com os valores atuais';
    } else if (evaluatedWeight === 0) {
      targetHint = 'Sem notas lançadas — escreve valores para simular';
    }

    const scoreClass = res.total === null ? '' : !res.minOk || res.total < 9.5 ? 'is-fail' : res.total >= 14 ? 'is-pass' : 'is-warn';

    const rowsHtml = cfg.items.map((it) => {
      const val = vals[it.id];
      const isCustom = state.saved.grades?.[it.id] !== undefined && state.saved.grades[it.id] !== '';
      const pct = val !== null ? Math.min(100, Math.max(0, (val / 20) * 100)) : 0;
      const statusText = isCustom ? 'Simulada' : it.status === 'published' ? 'Lançada' : it.status === 'provisional' ? 'Provisória' : 'Por lançar';
      const statusClass = isCustom ? '' : it.status;

      return `
        <div class="grade-row">
          <div>
            <div class="grade-item-name">${it.label}</div>
            <div class="grade-item-note">${it.note}</div>
          </div>
          <div class="mono" style="color:var(--text-secondary)">${Math.round(it.weight * 100)}%</div>
          <div class="grade-col-status grade-status ${statusClass}">${statusText}</div>
          <div class="grade-col-bar">
            <div class="grade-bar-track">
              <div class="chart-pass-line"></div>
              <div class="grade-bar-fill" style="width:${pct}%;background:${c.color}"></div>
            </div>
          </div>
          <div class="grade-input-wrap">
            <input type="number" min="0" max="20" step="0.1" placeholder="—" value="${val !== null ? val : ''}" class="grade-input ${isCustom ? 'is-simulated' : ''}" data-grade-id="${it.id}" aria-label="Nota ${it.label}" />
            <span class="grade-scale mono">/20</span>
          </div>
        </div>
      `;
    }).join('');

    return `
      <section class="grade-panel">
        <div class="grade-panel-head">
          <div>
            <div class="course-block-title">
              <span class="course-dot" style="background:${c.color}"></span>
              <h2>${c.name}</h2>
              <span class="course-code-muted mono">${c.code} · ${c.ects} ECTS</span>
            </div>
            <div class="course-formula-bar mono">${c.formula}</div>
          </div>
          <div class="grade-panel-score">
            <span class="grade-big mono ${scoreClass}">${res.total !== null ? res.total.toFixed(1) : '—'}<span class="grade-scale"> / 20</span></span>
            <a class="mini-link" href="${cfg.pautaUrl}" target="_blank" rel="noopener">${cfg.pautaLabel} ↗</a>
          </div>
        </div>
        <div class="grade-rows">
          <div class="grade-row grade-row-head">
            <div>Componente</div><div>Peso</div><div class="grade-col-status">Estado</div><div class="grade-col-bar">Progresso</div><div style="text-align:right">Nota</div>
          </div>
          ${rowsHtml}
        </div>
        <div class="grade-panel-foot">
          <div class="grade-foot-pills mono">
            <span>Avaliado: <strong>${Math.round(evaluatedWeight * 100)}%</strong></span>
            ${res.breakdown.map((b) => `<span>${b}</span>`).join('')}
          </div>
          <span>${targetHint}</span>
        </div>
      </section>
    `;
  }).join('');

  const simBarHtml = `
    <div class="sim-bar">
      <span>Preencher restantes provas por realizar com:</span>
      <div class="sim-presets">
        <button type="button" class="btn btn-subtle mono" data-sim-preset="10">10.0</button>
        <button type="button" class="btn btn-subtle mono" data-sim-preset="12">12.0</button>
        <button type="button" class="btn btn-subtle mono" data-sim-preset="14">14.0</button>
        <button type="button" class="btn btn-subtle mono" data-sim-preset="16">16.0</button>
        ${simulatedCount > 0 ? '<button type="button" class="btn btn-subtle" data-sim-preset="clear">Limpar simulações</button>' : ''}
      </div>
    </div>
  `;

  return `${summaryHtml}${simBarHtml}<div class="grades-stack">${panelsHtml}</div>`;
}

function renderAbsences() {
  const list = state.course === 'ALL' ? ABSENCES_CONFIG : ABSENCES_CONFIG.filter((a) => a.course === state.course);

  const totalClasses = ABSENCES_CONFIG.reduce((s, a) => s + a.classesHeld, 0);
  const totalFaltas = ABSENCES_CONFIG.reduce((s, a) => s + getAbsenceCount(a), 0);
  const mandatoryList = ABSENCES_CONFIG.filter((a) => a.mandatory);
  const mandatoryFaltas = mandatoryList.reduce((s, a) => s + getAbsenceCount(a), 0);
  const anyOver = mandatoryList.some((a) => getAbsenceCount(a) > a.maxAllowed);
  const globalAttendancePct = Math.round(((totalClasses - Math.min(totalClasses, totalFaltas)) / totalClasses) * 100);

  const summaryHtml = `
    <section class="summary-grid-3">
      <div class="summary-tile">
        <div class="summary-tile-label">Assiduidade Global (PACO)</div>
        <div class="summary-tile-value mono">${globalAttendancePct}%</div>
        <div class="summary-tile-sub">${totalClasses - totalFaltas} presenças em ${totalClasses} aulas dadas</div>
      </div>
      <div class="summary-tile">
        <div class="summary-tile-label">Faltas em Turmas c/ Limite</div>
        <div class="summary-tile-value mono" style="color:${anyOver ? 'var(--danger)' : 'var(--green)'}">${mandatoryFaltas}</div>
        <div class="summary-tile-sub">${anyOver ? 'Atenção: limite ultrapassado!' : 'Todas dentro do limite (FP, IEI e AC P3)'}</div>
      </div>
      <div class="summary-tile">
        <div class="summary-tile-label">Faltas Estatísticas (Sem RPF)</div>
        <div class="summary-tile-value mono">${totalFaltas - mandatoryFaltas}</div>
        <div class="summary-tile-sub">C-IC e ALGAA não reprovam por faltas</div>
      </div>
    </section>
  `;

  const rowsHtml = list.map((a) => {
    const c = COURSES[a.course];
    const count = getAbsenceCount(a);
    const held = Math.max(a.classesHeld, count);
    const presPct = Math.max(0, Math.round(((held - count) / held) * 100));
    const isSimulated = state.saved.absences?.[a.id] !== undefined && state.saved.absences[a.id] !== a.absences;

    let marginHtml = '<span class="margin-pill neutral">Sem limite RPF</span>';
    if (a.mandatory) {
      const rem = a.maxAllowed - count;
      if (rem < 0) marginHtml = `<span class="margin-pill over">Excedido (${Math.abs(rem)} acima!)</span>`;
      else if (rem === 0) marginHtml = '<span class="margin-pill tight">No limite (0 margem)</span>';
      else if (rem === 1) marginHtml = `<span class="margin-pill tight">Margem: +1 falta (máx. ~${a.maxAllowed})</span>`;
      else marginHtml = `<span class="margin-pill ok">Margem: +${rem} faltas (máx. ~${a.maxAllowed})</span>`;
    }

    const datesHtml = a.dates.length
      ? `<div class="missed-dates">${a.dates.map((d) => `<span class="missed-chip mono ${d.recent ? 'recent' : ''}" title="${d.label}">${d.date}</span>`).join('')}</div>`
      : '';

    return `
      <div class="absence-row">
        <div>
          <div class="row-title-line">
            <span class="uc-tag"><span class="course-dot" style="background:${c.color}"></span>${c.short}</span>
            <span class="row-title">${c.name}</span>
            <span class="ai-tag mono">${a.turma} · ${a.compType}</span>
            ${isSimulated ? '<span class="gap-tag">Simulado</span>' : ''}
          </div>
          <div class="grade-item-note" style="margin-top:2px">${a.ruleNote}</div>
          ${datesHtml}
        </div>
        <div class="abs-hide-sm">
          <span class="regime-pill ${a.mandatory ? 'mandatory' : 'stat'}">
            ${a.mandatory ? `Máx. ${Math.round(a.maxPct * 100)}%` : 'Estatística'}
          </span>
        </div>
        <div class="mono abs-hide-sm" style="color:var(--text-secondary)">${a.classesHeld} dadas</div>
        <div class="abs-hide-sm">
          <div style="display:flex;justify-content:space-between;font-size:0.73rem;margin-bottom:4px">
            <span class="mono">${presPct}% presenças</span>
          </div>
          <div class="grade-bar-track">
            <div class="grade-bar-fill" style="width:${presPct}%;background:${a.mandatory && count > a.maxAllowed ? 'var(--danger)' : c.color}"></div>
          </div>
        </div>
        <div>${marginHtml}</div>
        <div class="stepper">
          <button class="step-btn" data-abs-step="-1" data-abs-id="${a.id}" aria-label="Diminuir faltas">−</button>
          <span class="step-val mono">${count}</span>
          <button class="step-btn" data-abs-step="1" data-abs-id="${a.id}" aria-label="Simular mais uma falta">+</button>
        </div>
      </div>
    `;
  }).join('');

  return `
    ${summaryHtml}
    <section class="absence-panel">
      <div class="absence-row absence-row-head">
        <div>Disciplina &amp; Turma</div>
        <div class="abs-hide-sm">Regra</div>
        <div class="abs-hide-sm">Sumários</div>
        <div class="abs-hide-sm">Assiduidade</div>
        <div>Margem Estimada (14 sem.)</div>
        <div style="text-align:right">Faltas</div>
      </div>
      ${rowsHtml}
    </section>
  `;
}

function renderSchedule() {
  const timetableHtml = WEEKLY_SCHEDULE.map((dayObj) => {
    const filteredSlots = state.course === 'ALL' ? dayObj.slots : dayObj.slots.filter((s) => s.course === state.course);
    return `
      <div class="day-col">
        <div class="day-head">
          <span>${dayObj.day}</span>
          <span class="mono">${filteredSlots.length ? `${filteredSlots.length} aula(s)` : 'Livre'}</span>
        </div>
        <div class="day-slots">
          ${
            filteredSlots.length
              ? filteredSlots.map((s) => {
                  const c = COURSES[s.course];
                  return `
                    <div class="class-card" style="--c-color:${c.color}">
                      <div class="class-time mono">${s.time}</div>
                      <div class="class-uc">${c.short} · ${c.name}</div>
                      <div class="class-meta mono">
                        <span>${s.turma}</span>
                        <span>Sala ${s.room}</span>
                      </div>
                    </div>
                  `;
                }).join('')
              : '<div class="day-free">Dia livre para estudo</div>'
          }
        </div>
      </div>
    `;
  }).join('');

  const courseEntries = state.course === 'ALL' ? Object.entries(COURSES) : [[state.course, COURSES[state.course]]];
  const supportHtml = courseEntries.map(([, c]) => `
    <article class="support-card">
      <div class="support-title">
        <h3><span class="course-dot" style="background:${c.color}"></span>${c.short} — ${c.name}</h3>
        <span class="ai-tag mono">${c.turmas}</span>
      </div>
      <div class="support-line"><strong>Docentes:</strong> ${c.coordinator}</div>
      <div class="support-line"><strong>Horário de Dúvidas (OT):</strong> ${c.ot}</div>
      <div class="support-links">
        ${c.resources.map((r) => `<a class="mini-link" href="${r.url}" target="_blank" rel="noopener">${r.label} ↗</a>`).join('')}
      </div>
    </article>
  `).join('');

  return `
    <div class="period-header"><span class="period-title">Horário Semanal Oficial (PACO · 7 Turmas sem sobreposição)</span></div>
    <section class="timetable-grid">${timetableHtml}</section>
    <div class="period-header"><span class="period-title">Horários de Dúvidas (OT), Docentes &amp; Materiais de Exame</span></div>
    <section class="support-grid">${supportHtml}</section>
  `;
}

/* Command Palette */
function getCommandEntries(query) {
  const q = query.trim().toLowerCase();
  const entries = [
    { group: 'Vistas', label: 'Visão Geral', sub: 'Dashboard Bento', action: () => switchView('overview', 'ALL') },
    { group: 'Vistas', label: 'Cronologia Oficial', sub: 'Exames e entregas (PACO + Moodle)', action: () => switchView('timeline') },
    { group: 'Vistas', label: 'Calendário de Exames', sub: 'Dez 2026 / Jan 2027 / Fev 2027', action: () => switchView('calendar') },
    { group: 'Vistas', label: 'Notas & Simulador', sub: 'Calcular médias finais', action: () => switchView('grades') },
    { group: 'Vistas', label: 'Assiduidade & Faltas', sub: '7 turmas do PACO e limites RPF', action: () => switchView('absences') },
    { group: 'Vistas', label: 'Horário, OT & Recursos', sub: 'Horário semanal, dúvidas e formulários', action: () => switchView('schedule') },
    { group: 'Vistas', label: 'Unidades Curriculares', sub: 'Detalhes das 5 disciplinas', action: () => switchView('courses') },
    { group: 'Ações', label: 'Sincronizar entre PC e telemóvel', sub: 'Copiar / importar código', action: () => openSyncModal() },
    { group: 'Ações', label: 'Exportar exames para Calendário (.ics)', sub: 'Apple / Google Calendar', action: () => exportIcsFile() },
    { group: 'Ações', label: 'Alternar tema claro / escuro', sub: 'Aparência', action: () => toggleTheme() },
    { group: 'Ações', label: 'Bloquear sessão neste dispositivo', sub: 'Pedir código novamente', action: () => lockSession() }
  ];

  Object.entries(COURSES).forEach(([key, c]) => {
    entries.push({
      group: 'Disciplinas',
      label: `${c.short} — ${c.name}`,
      sub: `${c.turmas}`,
      dot: c.color,
      action: () => switchView('courses', key)
    });
    c.resources.forEach((r) => {
      entries.push({
        group: 'Recursos Oficiais',
        label: `${c.short} · ${r.label}`,
        sub: 'Abrir no eLearning ↗',
        dot: c.color,
        action: () => window.open(r.url, '_blank', 'noopener')
      });
    });
  });

  getMergedAssessments().forEach((item) => {
    const c = COURSES[item.course];
    entries.push({
      group: 'Avaliações & Exames',
      label: `${c.short} · ${item.title}`,
      sub: `${item.shortDay} ${item.time || ''} · ${item.weight}`,
      dot: c.color,
      action: () => {
        state.expandedId = item.id;
        switchView('timeline', 'ALL');
      }
    });
  });

  if (!q) return entries.slice(0, 11);
  return entries.filter((e) => `${e.label} ${e.sub} ${e.group}`.toLowerCase().includes(q)).slice(0, 14);
}

let currentCmdList = [];

function renderCmdResults(query) {
  currentCmdList = getCommandEntries(query);
  state.cmdIndex = 0;
  const container = document.getElementById('cmdResults');
  if (!currentCmdList.length) {
    container.innerHTML = '<div style="padding:24px;text-align:center;color:var(--text-muted);font-size:0.82rem">Nenhum resultado encontrado.</div>';
    return;
  }
  let lastGroup = '';
  container.innerHTML = currentCmdList
    .map((e, idx) => {
      const groupHtml = e.group !== lastGroup ? `<div class="cmd-group-label">${e.group}</div>` : '';
      lastGroup = e.group;
      return `
        ${groupHtml}
        <button class="cmd-item ${idx === 0 ? 'selected' : ''}" data-cmd-idx="${idx}">
          <span class="cmd-item-left">
            ${e.dot ? `<span class="course-dot" style="background:${e.dot}"></span>` : ''}
            <span>${e.label}</span>
          </span>
          <span class="cmd-item-sub mono">${e.sub}</span>
        </button>
      `;
    })
    .join('');

  container.querySelectorAll('.cmd-item').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.cmdIdx);
      document.getElementById('cmdModal').close();
      currentCmdList[idx]?.action();
    });
  });
}

function openCmdPalette() {
  if (!state.unlocked) return;
  const modal = document.getElementById('cmdModal');
  const input = document.getElementById('cmdInput');
  input.value = '';
  renderCmdResults('');
  modal.showModal();
  input.focus();
}

/* Cross-Device Sync Modal */
function openSyncModal() {
  const payload = btoa(unescape(encodeURIComponent(JSON.stringify(state.saved))));
  document.getElementById('syncCodeBox').value = payload;
  document.getElementById('syncFeedback').hidden = true;
  document.getElementById('syncModal').showModal();
}

function bindDynamicEvents() {
  document.querySelectorAll('[data-action="toggle-done"]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = btn.dataset.id;
      const current = getMergedAssessments().find((i) => i.id === id);
      state.saved.done = state.saved.done || {};
      state.saved.done[id] = current ? !current.done : true;
      persistSaved();
      renderAll();
    });
  });

  const toggleCompletedBtn = document.getElementById('toggleCompletedBtn');
  if (toggleCompletedBtn) {
    toggleCompletedBtn.addEventListener('click', () => {
      state.showCompleted = !state.showCompleted;
      renderAll();
    });
  }

  document.querySelectorAll('[data-cal-day]').forEach((cell) => {
    cell.addEventListener('click', () => {
      state.selectedCalDate = cell.dataset.calDay;
      renderAll();
    });
  });

  document.querySelectorAll('[data-sim-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.simPreset;
      state.saved.grades = state.saved.grades || {};
      const keys = state.course === 'ALL' ? Object.keys(GRADE_CONFIG) : [state.course];
      if (mode === 'clear') {
        keys.forEach((k) => GRADE_CONFIG[k].items.forEach((it) => { delete state.saved.grades[it.id]; }));
      } else {
        const val = Number(mode);
        keys.forEach((k) => GRADE_CONFIG[k].items.forEach((it) => {
          if (it.value === null) state.saved.grades[it.id] = val;
        }));
      }
      persistSaved();
      renderAll();
    });
  });

  document.querySelectorAll('[data-action="edit"]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      openEditModal(btn.dataset.id);
    });
  });

  document.querySelectorAll('[data-action="expand"]').forEach((row) => {
    row.addEventListener('click', () => {
      const id = row.dataset.id;
      state.expandedId = state.expandedId === id ? null : id;
      renderAll();
    });
  });

  document.querySelectorAll('[data-jump-view]').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.jumpView));
  });

  document.querySelectorAll('[data-jump-grade]').forEach((row) => {
    row.addEventListener('click', () => switchView('grades', row.dataset.jumpGrade));
  });

  document.querySelectorAll('[data-grade-id]').forEach((input) => {
    input.addEventListener('change', () => {
      const id = input.dataset.gradeId;
      state.saved.grades = state.saved.grades || {};
      const raw = input.value.trim();
      if (raw === '') delete state.saved.grades[id];
      else state.saved.grades[id] = Number(Math.min(20, Math.max(0, Number(raw))).toFixed(1));
      persistSaved();
      renderAll();
    });
  });

  document.querySelectorAll('[data-abs-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.absId;
      const step = Number(btn.dataset.absStep);
      const base = ABSENCES_CONFIG.find((a) => a.id === id);
      if (!base) return;
      const nextVal = Math.max(0, getAbsenceCount(base) + step);
      state.saved.absences = state.saved.absences || {};
      if (nextVal === base.absences) delete state.saved.absences[id];
      else state.saved.absences[id] = nextVal;
      persistSaved();
      renderAll();
    });
  });

  document.querySelectorAll('[data-cal-jump]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [y, m] = btn.dataset.calJump.split('-').map(Number);
      state.calYear = y;
      state.calMonth = m;
      renderAll();
    });
  });

  const prev = document.getElementById('prevMonthBtn');
  const next = document.getElementById('nextMonthBtn');
  if (prev && next) {
    prev.addEventListener('click', () => {
      state.calMonth -= 1;
      if (state.calMonth < 0) { state.calMonth = 11; state.calYear -= 1; }
      renderAll();
    });
    next.addEventListener('click', () => {
      state.calMonth += 1;
      if (state.calMonth > 11) { state.calMonth = 0; state.calYear += 1; }
      renderAll();
    });
  }
}

function openEditModal(id) {
  const item = getMergedAssessments().find((i) => i.id === id);
  if (!item) return;
  const c = COURSES[item.course];
  document.getElementById('modalCourseTag').textContent = `${c.code} · ${c.name}`;
  document.getElementById('modalTitle').textContent = item.title;
  document.getElementById('editItemId').value = id;
  document.getElementById('editDate').value = item.date || '';
  document.getElementById('editTime').value = item.time || '';
  document.getElementById('editLocation').value = state.saved.custom?.[id]?.location || '';
  document.getElementById('editNote').value = item.personalNote || '';
  document.getElementById('editModal').showModal();
}

function renderAll() {
  if (!state.unlocked) return;
  const all = getMergedAssessments();
  const filtered = filterItems(all);

  renderSidebar(all);
  renderHeader();
  renderActionStrip(all);

  const area = document.getElementById('contentArea');
  if (state.view === 'overview') area.innerHTML = renderOverview(all);
  else if (state.view === 'timeline') area.innerHTML = renderTimeline(filtered);
  else if (state.view === 'courses') area.innerHTML = renderCourses(filtered);
  else if (state.view === 'calendar') area.innerHTML = renderCalendar(filtered);
  else if (state.view === 'grades') area.innerHTML = renderGrades();
  else if (state.view === 'absences') area.innerHTML = renderAbsences();
  else area.innerHTML = renderSchedule();

  bindDynamicEvents();
}

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  const metaTheme = document.getElementById('metaThemeColor');
  if (metaTheme) metaTheme.setAttribute('content', theme === 'dark' ? '#09090b' : '#f6f7f9');
  const icon = theme === 'dark' ? SUN_SVG : MOON_SVG;
  document.getElementById('themeToggle').innerHTML = icon;
  document.getElementById('themeToggleMobile').innerHTML = icon;
}

function toggleTheme() {
  const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
  state.saved.theme = next;
  persistSaved();
  applyTheme(next);
}

function closeMobileSidebar() {
  document.getElementById('sidebar').classList.remove('open');
  document.getElementById('sidebarBackdrop').classList.remove('open');
}

async function init() {
  applyTheme(state.saved.theme || 'dark');

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    let refreshing = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!refreshing) {
        refreshing = true;
        location.reload();
      }
    });
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then((reg) => reg.update()).catch(() => {});
  }

  document.getElementById('unlockForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('lockError');
    const btn = document.getElementById('unlockBtn');
    errEl.hidden = true;

    if (!window.crypto?.subtle) {
      errEl.textContent = 'O WebCrypto requer HTTPS ou localhost — abre o link online do GitHub Pages.';
      errEl.hidden = false;
      return;
    }

    const pin = document.getElementById('pinInput').value;
    btn.disabled = true;
    btn.textContent = 'A desencriptar...';
    try {
      const salt = b64ToBytes(window.UA_VAULT.salt);
      const key = await deriveKeyFromPin(pin, salt, window.UA_VAULT.iter);
      const data = await decryptVaultWithKey(key);
      const rawKey = new Uint8Array(await crypto.subtle.exportKey('raw', key));
      const b64Key = bytesToB64(rawKey);
      if (document.getElementById('rememberDevice').checked) {
        localStorage.setItem(SESSION_KEY_STORAGE, b64Key);
      } else {
        sessionStorage.setItem(SESSION_KEY_STORAGE, b64Key);
      }
      enterDashboard(data);
    } catch {
      errEl.textContent = 'Código incorreto. Tenta novamente.';
      errEl.hidden = false;
      document.getElementById('pinInput').select();
    } finally {
      btn.disabled = false;
      btn.textContent = 'Desbloquear';
    }
  });

  document.getElementById('lockAppBtn').addEventListener('click', lockSession);
  document.getElementById('themeToggle').addEventListener('click', toggleTheme);
  document.getElementById('themeToggleMobile').addEventListener('click', toggleTheme);
  document.getElementById('cmdTrigger').addEventListener('click', openCmdPalette);
  document.getElementById('cmdOpenMobile').addEventListener('click', openCmdPalette);
  document.getElementById('exportIcsBtn').addEventListener('click', exportIcsFile);
  document.getElementById('syncOpenBtn').addEventListener('click', openSyncModal);

  const syncModal = document.getElementById('syncModal');
  document.getElementById('closeSyncBtn').addEventListener('click', () => syncModal.close());
  document.getElementById('copySyncBtn').addEventListener('click', async () => {
    const box = document.getElementById('syncCodeBox');
    box.select();
    try { await navigator.clipboard.writeText(box.value); } catch {}
    const fb = document.getElementById('syncFeedback');
    fb.textContent = 'Código copiado! Cola-o no outro dispositivo e clica em Importar.';
    fb.hidden = false;
  });
  document.getElementById('applySyncBtn').addEventListener('click', () => {
    const fb = document.getElementById('syncFeedback');
    try {
      const raw = document.getElementById('syncCodeBox').value.trim();
      const parsed = JSON.parse(decodeURIComponent(escape(atob(raw))));
      state.saved = {
        done: parsed.done || {},
        custom: parsed.custom || {},
        grades: parsed.grades || {},
        absences: parsed.absences || {},
        theme: parsed.theme || state.saved.theme || 'dark'
      };
      persistSaved();
      applyTheme(state.saved.theme);
      renderAll();
      fb.style.color = 'var(--green)';
      fb.textContent = 'Estado sincronizado com sucesso!';
      fb.hidden = false;
    } catch {
      fb.style.color = 'var(--danger)';
      fb.textContent = 'Código inválido. Verifica se copiaste o texto completo.';
      fb.hidden = false;
    }
  });

  document.getElementById('menuToggle').addEventListener('click', () => {
    document.getElementById('sidebar').classList.toggle('open');
    document.getElementById('sidebarBackdrop').classList.toggle('open');
  });
  document.getElementById('sidebarBackdrop').addEventListener('click', closeMobileSidebar);

  document.querySelectorAll('.nav-item, .mob-tab').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });

  document.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.seg-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.type = btn.dataset.type;
      renderAll();
    });
  });

  document.getElementById('hideRecurso').addEventListener('change', (e) => {
    state.hideRecurso = e.target.checked;
    renderAll();
  });

  const cmdModal = document.getElementById('cmdModal');
  const cmdInput = document.getElementById('cmdInput');
  cmdInput.addEventListener('input', (e) => renderCmdResults(e.target.value));
  cmdInput.addEventListener('keydown', (e) => {
    const items = document.querySelectorAll('.cmd-item');
    if (!items.length) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      state.cmdIndex = (state.cmdIndex + 1) % items.length;
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      state.cmdIndex = (state.cmdIndex - 1 + items.length) % items.length;
    } else if (e.key === 'Enter') {
      e.preventDefault();
      cmdModal.close();
      currentCmdList[state.cmdIndex]?.action();
      return;
    } else return;
    items.forEach((el, i) => el.classList.toggle('selected', i === state.cmdIndex));
    items[state.cmdIndex]?.scrollIntoView({ block: 'nearest' });
  });
  cmdModal.addEventListener('click', (e) => { if (e.target === cmdModal) cmdModal.close(); });

  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' && state.unlocked) {
      e.preventDefault();
      if (cmdModal.open) cmdModal.close();
      else openCmdPalette();
    }
  });

  const modal = document.getElementById('editModal');
  document.getElementById('closeModalBtn').addEventListener('click', () => modal.close());
  document.getElementById('cancelModalBtn').addEventListener('click', () => modal.close());
  document.getElementById('clearCustomBtn').addEventListener('click', () => {
    const id = document.getElementById('editItemId').value;
    if (state.saved.custom?.[id]) {
      delete state.saved.custom[id];
      persistSaved();
    }
    modal.close();
    renderAll();
  });
  document.getElementById('editForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const id = document.getElementById('editItemId').value;
    state.saved.custom = state.saved.custom || {};
    state.saved.custom[id] = {
      date: document.getElementById('editDate').value || undefined,
      time: document.getElementById('editTime').value || undefined,
      location: document.getElementById('editLocation').value.trim() || undefined,
      note: document.getElementById('editNote').value.trim() || undefined
    };
    persistSaved();
    modal.close();
    renderAll();
  });

  document.getElementById('resetLocalBtn').addEventListener('click', () => {
    if (confirm('Repor todas as marcações, faltas/notas simuladas e datas personalizadas neste dispositivo?')) {
      localStorage.removeItem(STORAGE_KEY);
      state.saved = { done: {}, custom: {}, grades: {}, absences: {}, theme: 'dark' };
      applyTheme('dark');
      renderAll();
    }
  });

  await tryAutoUnlock();
}

init();
