/* Hub de estudo. Sem bibliotecas, tirando o KaTeX para as fórmulas.
   A matéria e o plano vêm de estudo-dados.js. As notas, faltas e contactos de quem fez o site vêm do cofre cifrado (vault.js) e só aparecem com o PIN.
   No endereço do GitHub, quem não entra com o PIN é visitante: escreve os seus próprios dados, guardados à parte neste aparelho.
   O que o aluno faz fica em saved (localStorage). saved.estudo é um mapa chave -> {v,t}; ganha sempre o registo mais recente.
   Chaves: t:ID tarefa feita, l:UC.TOPICO estudado, e:UC.TOPICO.N exercício (1 certo, 0 a rever),
           m:ID tarefa mudada de dia ("x" = retirada), x:ID tarefa acrescentada, q:UC.TOPICO.ID exercício pedido ao Claude.
           Só de visitantes: w:ID turma e limite de faltas, a:ID aula do horário, p:ID entrega, o:plano plano vazio, o:ola boas-vindas lidas. */
const Hub = (() => {
  const { UCS, PLANO, FEITAS, FICHEIROS, E } = window.ESTUDO;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const NO_CLAUDE = 'claude' in window, IA = NO_CLAUDE ? 'Claude' : 'Explicador';
  const ultimo = PLANO[PLANO.length - 1][0];

  /* ---------- datas e números ---------- */
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const hoje = () => iso(new Date());
  const data = (i) => { const [a, m, d] = i.split('-').map(Number); return new Date(a, m - 1, d); };
  const dias = (a, b) => Math.round((data(b) - data(a)) / 864e5);
  const maisDias = (i, n) => { const d = data(i); d.setDate(d.getDate() + n); return iso(d); };
  const eData = (s) => /^\d{4}-\d\d-\d\d$/.test(s) && !Number.isNaN(+data(s)) && iso(data(s)) === s;
  const fmt = (i, o) => data(i).toLocaleDateString('pt-PT', o);
  const longa = (i) => fmt(i, { weekday: 'long', day: 'numeric', month: 'long' });
  const curta = (i) => fmt(i, { day: 'numeric', month: 'long' });
  const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const mini = (i) => `${data(i).getDate()} ${MES[data(i).getMonth()]}`;
  const maiusc = (t) => t[0].toUpperCase() + t.slice(1);
  const horas = (m) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60}` : ''}`);
  const nf = (x, d = 1) => x.toFixed(d).replace('.', ',');
  const soma = (ts) => ts.reduce((a, t) => a + t.min, 0);
  const quando = (d) => { const n = dias(hoje(), d); return n === 0 ? 'hoje' : n === 1 ? 'amanhã' : n > 0 ? `daqui a ${n} dias` : n === -1 ? 'ontem' : `há ${-n} dias`; };

  /* ---------- estado ---------- */
  const CHAVE_COFRE = 'ua_hub_key_v1', GUARDAS = { eu: 'ua_hub_state_v2', visita: 'ua_hub_visitante_v1' };
  const saved = { estudo: {}, tema: 'auto', letra: 'normal', menu: 'aberto' };
  const ler = (k) => { try { return localStorage.getItem(k) ?? sessionStorage.getItem(k); } catch { return null; } };
  let perfil = NO_CLAUDE || ler(CHAVE_COFRE) ? 'eu' : 'visita';
  const visita = () => perfil === 'visita';
  const ouvintes = [];
  const gravar = () => { try { localStorage.setItem(GUARDAS[perfil], JSON.stringify(saved)); } catch { /* sem armazenamento */ } };
  const val = (k) => saved.estudo[k]?.v;
  function por(k, v) { saved.estudo[k] = { v, t: Math.max(Date.now(), (saved.estudo[k]?.t || 0) + 1) }; gravar(); ouvintes.forEach((f) => f()); }

  /* Tudo o que vem de fora (código colado, conta, armazenamento) passa por aqui. O que não tiver a forma certa fica de fora. */
  const TAREFA = /^(\d{4}-\d\d-\d\d\.\d{1,3}|a[a-z0-9]{1,30})$/, texto_ = (v, n) => typeof v === 'string' && v.length <= n, num = (v, a, b) => typeof v === 'number' && Number.isFinite(v) && v >= a && v <= b;
  const topOk = (s, ex) => { const [a, b, c, ...z] = s.split('.'), t = topico(uc(a), b); return Boolean(t) && !z.length && (ex ? /^\d{1,3}$/.test(c || '') ? +c < t.ex.length : /^c[a-z0-9]{1,30}$/.test(c || '') : c === undefined); };
  const sim = (v) => v === 0 || v === 1;
  const VALE = {
    t: (i, v) => TAREFA.test(i) && sim(v), l: (i, v) => topOk(i) && sim(v), e: (i, v) => topOk(i, 1) && sim(v), m: (i, v) => TAREFA.test(i) && (v === 'x' || eData(v)),
    x: (i, v) => /^a[a-z0-9]{1,30}$/.test(i) && typeof v === 'object' && eData(v.d) && Boolean(uc(v.uc)) && num(v.min, 1, 600) && texto_(v.txt, 400) && (v.top === null || v.top === 'treino' || (typeof v.top === 'string' && Boolean(topico(uc(v.uc), v.top)))),
    q: (i, v) => topOk(i, 1) && /\.c[^.]*$/.test(i) && typeof v === 'object' && texto_(v.q, 4000) && texto_(v.s, 6000) && [1, 2, 3].includes(v.d) && (v.k === 'ab' || (v.k === 'num' && num(v.a, -1e15, 1e15)) || (v.k === 'mc' && Array.isArray(v.o) && v.o.length === 4 && v.o.every((o) => texto_(o, 800)) && [0, 1, 2, 3].includes(v.a))),
    i: (i, v) => /^[a-z0-9]{1,30}$/.test(i) && typeof v === 'object' && texto_(v.txt, 700),
    c: (i, v) => ID.test(i) && typeof v === 'object' && Object.entries(v).every(([k, x]) => (k === 'date' ? eData(x) : k === 'time' ? /^([01]\d|2[0-3]):[0-5]\d$/.test(x) : ['location', 'note'].includes(k) && texto_(x, 1000))),
    g: (i, v) => ID.test(i) && num(v, 0, 20), f: (i, v) => ID.test(i) && num(v, 0, 200) && Number.isInteger(v), d: (i, v) => ID.test(i) && sim(v), n: (i, v) => /^[a-z]+\.\d+$/.test(i) && num(v, 0, 20),
    w: (i, v) => ID.test(i) && typeof v === 'object' && texto_(v.turma, 40) && (v.lim === null || (num(v.lim, 0, 200) && Number.isInteger(v.lim))),
    a: (i, v) => ID.test(i) && typeof v === 'object' && [0, 1, 2, 3, 4, 5].includes(v.dia) && eHora(v.de) && eHora(v.ate) && Boolean(uc(v.uc)) && texto_(v.turma, 40) && texto_(v.sala, 40),
    p: (i, v) => ID.test(i) && typeof v === 'object' && Boolean(uc(v.uc)) && texto_(v.txt, 140) && eData(v.d) && (v.link === '' || (texto_(v.link, 500) && /^https:\/\//.test(v.link))),
    o: (i, v) => ['plano', 'ola'].includes(i) && sim(v)
  };
  const eHora = (x) => /^([01]\d|2[0-3]):[0-5]\d$/.test(x);
  const ID = /^[a-z0-9-]{1,40}$/;
  function vale(k, x) {
    if (!x || typeof x !== 'object' || !num(x.t, 0, Date.now() + 864e5) || !('v' in x)) return false;
    const m = /^([a-z]):(.+)$/.exec(k);
    try { return Boolean(m && Object.hasOwn(VALE, m[1]) && (x.v === null || VALE[m[1]](m[2], x.v))); } catch { return false; }
  }
  function juntar(o) {
    let mudou = false;
    for (const [k, x] of Object.entries(o && typeof o === 'object' ? o : {})) if (vale(k, x) && (!Object.hasOwn(saved.estudo, k) || x.t > saved.estudo[k].t)) { saved.estudo[k] = { v: x.v, t: x.t }; mudou = true; }
    if (mudou) gravar();
    return mudou;
  }
  /* Guardas de versões antigas tinham datas, notas, faltas e entregas em mapas sem data: entram como os registos mais antigos. */
  function juntarTudo(o) {
    if (!o || typeof o !== 'object' || Array.isArray(o)) return false;
    let m = juntar(o.estudo);
    const antigo = (mapa, letra, f) => { for (const [k, v] of Object.entries(mapa && typeof mapa === 'object' ? mapa : {})) if (v !== '' && v !== null) m = juntar({ [letra + ':' + k]: { v: f(v), t: 1 } }) || m; };
    antigo(o.custom, 'c', (c) => Object.fromEntries([['date', c.date], ['time', c.time], ['location', c.location], ['note', c.note || c.notes]].filter(([, x]) => typeof x === 'string' && x)));
    antigo(o.grades, 'g', Number); antigo(o.absences, 'f', Number); antigo(o.done, 'd', (v) => (v ? 1 : 0));
    return m;
  }
  /* Corre f e devolve uma função que repõe tudo o que f mudou em saved.estudo. */
  function comAnular(f) {
    const antes = {};
    const r = f((k, v) => { antes[k] ??= { v: saved.estudo[k]?.v }; por(k, v); antes[k].t = saved.estudo[k].t; });
    return { r, anular: () => { let velho = 0; for (const [k, a] of Object.entries(antes)) if (saved.estudo[k]?.t === a.t) por(k, a.v === undefined ? null : a.v); else velho++; desenhar(); if (velho) avisar('Parte disto já tinha sido mudada depois. Essa parte ficou como está.'); } };
  }

  /* ---------- cofre (notas, faltas, contactos) ---------- */
  let cofre = null, chaveCofre = null;
  const doCofre = [], mudouCofre = () => doCofre.forEach((f) => f());
  const bytes = (b) => Uint8Array.from(atob(b), (c) => c.charCodeAt(0));
  async function abrirCofre(key) {
    const v = window.UA_VAULT;
    cofre = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes(v.iv) }, key, bytes(v.ct))));
    chaveCofre = key; mudarPerfil('eu'); mudouCofre();
  }
  /* Lê o que este perfil tem guardado neste aparelho. */
  function carregar(inicio) {
    saved.estudo = {};
    try {
      const g = JSON.parse(ler(GUARDAS[perfil]) || '{}');
      if (['light', 'dark', 'auto'].includes(g.tema)) saved.tema = g.tema; if (['normal', 'grande', 'enorme'].includes(g.letra)) saved.letra = g.letra; if (['aberto', 'fechado'].includes(g.menu)) saved.menu = g.menu;
      if (typeof g.modelo === 'string') saved.modelo = g.modelo; if (typeof g.ia === 'string') saved.ia = g.ia; juntarTudo(g); /* no fim, porque volta a gravar tudo */
    } catch { /* guarda ilegível: começa de novo */ }
    if (inicio && visita() && !ler(GUARDAS.visita)) { /* quem já estudava aqui sem PIN fica com o progresso, menos se o aparelho mostrar que houve um PIN */
      try {
        const g = JSON.parse(ler(GUARDAS.eu) || '{}'), e = Object.entries(g.estudo || {});
        if (!ler('ua_hub_groq_v1') && !ler('ua_hub_gemini_v1') && !e.some(([k]) => /^[gfd]:/.test(k))) juntar(Object.fromEntries(e.filter(([k]) => /^[tlemxqi]:/.test(k))));
      } catch { /* nada para trazer */ }
    }
  }
  function mudarPerfil(p) {
    if (perfil === p || NO_CLAUDE) return;
    perfil = p; sorteios = {}; $('#aviso').classList.remove('ver'); $('#aviso').replaceChildren(); carregar(); gravar(); aspeto();
  }
  /* As chaves das API (Groq e Gemini) ficam só neste aparelho: a de quem tem o PIN, cifrada com a chave que sai dele; a de um visitante, tal como a colou. Nunca entram no código nem no GitHub. */
  const guardaIA = (p) => (visita() ? 'ua_hub_visitante_' : 'ua_hub_') + p + '_v1', b64 = (u) => btoa(String.fromCharCode(...new Uint8Array(u)));
  async function lerChave(p) {
    if (visita()) return ler(guardaIA(p));
    try { const g = JSON.parse(ler(guardaIA(p))); return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes(g.iv) }, chaveCofre, bytes(g.ct))); } catch { return null; }
  }
  async function guardarChave(p, k) {
    if (!k) { try { localStorage.removeItem(guardaIA(p)); } catch { /* nada guardado */ } return; }
    if (visita()) { try { localStorage.setItem(guardaIA(p), k); } catch { /* só nesta visita */ } return; }
    const iv = crypto.getRandomValues(new Uint8Array(12)), ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, chaveCofre, new TextEncoder().encode(k));
    try { localStorage.setItem(guardaIA(p), JSON.stringify({ iv: b64(iv), ct: b64(ct) })); } catch { /* só nesta visita */ }
  }
  async function abrirComPin(pin, lembrar) {
    const v = window.UA_VAULT, base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveKey']);
    const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: bytes(v.salt), iterations: v.iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
    await abrirCofre(key);
    const raw = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.exportKey('raw', key))));
    try { (lembrar ? localStorage : sessionStorage).setItem(CHAVE_COFRE, raw); } catch { /* só nesta visita */ }
  }
  const esquecerPin = () => { try { localStorage.removeItem(CHAVE_COFRE); sessionStorage.removeItem(CHAVE_COFRE); } catch { /* nada guardado */ } };
  async function tentarAbrir() {
    const raw = ler(CHAVE_COFRE);
    const sair = () => { esquecerPin(); mudarPerfil('visita'); mudouCofre(); desenhar(); };
    if (!raw) return;
    if (!window.UA_VAULT || !crypto.subtle) return NO_CLAUDE ? undefined : sair();
    try { await abrirCofre(await crypto.subtle.importKey('raw', bytes(raw), 'AES-GCM', false, ['encrypt', 'decrypt'])); desenhar(); } catch { sair(); }
  }
  const NO_COFRE = { algaa: 'ALGAA', iei: 'IEI', cic: 'CIC', fp: 'FP', ac: 'AC' };
  const PROVA = { algaa: ['algaa-t2', 'algaa-recurso'], iei: ['iei-ntp', 'iei-recurso'], cic: ['cic-t2', 'cic-recurso'], fp: ['fp-apf', 'fp-recurso'], ac: ['ac-t2-p2', 'ac-recurso'] };

  /* As regras de avaliação são das cadeiras, iguais para toda a gente. Os valores são de quem os escreve. */
  const AVALIA = {
    FP: [['atp1', 'ATP1, 1.ª prova teórico-prática', 0.15], ['api', 'API, avaliação prática intermédia', 0.1], ['proj', 'Projeto', 0.05], ['aa', 'AA, avaliação nas aulas', 0.05], ['atp2', 'ATP2, 2.ª prova teórico-prática', 0.15], ['apf', 'APF, avaliação prática final', 0.5]],
    AC: [['t1', 'Teste TP 1', 0.3], ['p1', 'Teste P 1', 0.16], ['ac', 'Exercícios nas aulas práticas', 0.04], ['t2', 'Teste TP 2', 0.3], ['p2', 'Teste P 2', 0.2]],
    ALGAA: [['t1', 'Prova escrita 1', 0.5], ['t2', 'Prova escrita 2', 0.5]], CIC: [['t1', 'Teste 1', 0.5], ['t2', 'Teste 2', 0.5]],
    IEI: [['p1', 'Projeto prático I', 0.25], ['p2', 'Projeto prático II', 0.25], ['ntp', 'Exame teórico-prático', 0.5]]
  };
  const NOTAS_VISITA = Object.fromEntries(Object.entries(AVALIA).map(([c, l]) => [c, { items: l.map(([i, label, weight]) => ({ id: `${c.toLowerCase()}-g-${i}`, label, weight, value: null })) }]));
  const TURMAS = [['FP', 'p', 'Prática', 2], ['FP', 'tp', 'Teórico-prática', 4], ['IEI', 'tp', 'Teórico-prática', 4], ['AC', 'p', 'Prática', 2], ['AC', 'tp', 'Teórico-prática', null], ['CIC', 'tp', 'Teórico-prática', null], ['ALGAA', 'tp', 'Teórico-prática', null]];
  const SEMANA = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
  const meus = (letra) => Object.entries(saved.estudo).filter(([k, x]) => k.startsWith(letra + ':') && x.v).map(([k, x]) => [k.slice(2), x.v]);
  function dadosVisita() {
    const aulas = meus('a');
    return {
      visita: true, student: {}, courses: {}, grades: NOTAS_VISITA,
      absences: TURMAS.map(([course, k, compType, max]) => { const id = `v-${course.toLowerCase()}-${k}`, w = val('w:' + id) || { turma: '', lim: max }; return { id, course, compType, turma: w.turma, mandatory: w.lim !== null, maxAllowed: w.lim, absences: 0, dates: [] }; }),
      assessments: meus('p').map(([id, p]) => ({ id, course: NO_COFRE[p.uc], category: 'projeto', title: p.txt, date: p.d, defaultDone: 0, links: p.link ? [{ url: p.link }] : [] })),
      weeklySchedule: SEMANA.map((day, i) => ({ day, slots: aulas.filter(([, a]) => a.dia === i).sort((x, y) => x[1].de.localeCompare(y[1].de)).map(([id, a]) => ({ id, time: `${a.de} às ${a.ate}`, course: NO_COFRE[a.uc], turma: a.turma, room: a.sala })) })).filter((d, i) => i < 5 || d.slots.length)
    };
  }
  /* Os dados pessoais que a página mostra: os do cofre, os do visitante, ou nenhuns enquanto o cofre abre. */
  const pessoal = () => cofre || (visita() ? dadosVisita() : null);

  const media = (pares) => { let s = 0, p = 0; for (const [v, w] of pares) if (v !== null && v !== undefined && !Number.isNaN(v)) { s += v * w; p += w; } return p ? s / p : null; };
  const minimo = (rot, x, min) => (x === null ? [] : [{ rot, x, min, ok: x >= min }]);
  const CONTAS = {
    FP(v) {
      const ctp = media([[v['fp-g-atp1'], 0.15], [v['fp-g-atp2'], 0.15]]), apf = v['fp-g-apf'];
      const pond = media([[v['fp-g-api'], 0.1], [v['fp-g-proj'], 0.05], [v['fp-g-aa'], 0.05], [apf, 0.5]]);
      const cp = apf !== null && pond !== null ? Math.max(pond, apf) : pond;
      return { total: media([[ctp, 0.3], [cp, 0.7]]), min: [...minimo('Teórico-prática', ctp, 6.5), ...minimo('Prática', cp, 6.5)] };
    },
    AC(v) {
      const nt = media([[v['ac-g-t1'], 0.5], [v['ac-g-t2'], 0.5]]), np = media([[v['ac-g-ac'], 0.1], [v['ac-g-p1'], 0.4], [v['ac-g-p2'], 0.5]]);
      return { total: media([[nt, 0.6], [np, 0.4]]), min: [...minimo('Teórica', nt, 7), ...minimo('Prática', np, 7)] };
    },
    ALGAA: (v) => ({ total: media([[v['algaa-g-t1'], 0.5], [v['algaa-g-t2'], 0.5]]), min: [] }),
    CIC: (v) => ({ total: media([[v['cic-g-t1'], 0.5], [v['cic-g-t2'], 0.5]]), min: [] }),
    IEI(v) {
      const np = media([[v['iei-g-p1'], 0.5], [v['iei-g-p2'], 0.5]]), ntp = v['iei-g-ntp'];
      return { total: media([[np, 0.5], [ntp, 0.5]]), min: [...minimo('Prática', np, 8), ...minimo('Exame', ntp, 8)] };
    }
  };
  const simulada = (id) => typeof val('g:' + id) === 'number';
  const notas = (u) => Object.fromEntries((cofre?.grades || NOTAS_VISITA)[NO_COFRE[u.id]].items.map((i) => [i.id, simulada(i.id) ? val('g:' + i.id) : i.value]));
  /* A nota mais baixa que, igual em tudo o que falta, dá 9,5 no fim e cumpre todos os mínimos. */
  function preciso(u) {
    if (!cofre && !visita()) return null;
    const v = notas(u), itens = (cofre?.grades || NOTAS_VISITA)[NO_COFRE[u.id]].items, falta = itens.filter((i) => v[i.id] === null || v[i.id] === undefined), peso = falta.reduce((a, i) => a + i.weight, 0);
    if (!falta.length) return { x: null, n: 0, peso };
    const passa = (x) => { const r = CONTAS[NO_COFRE[u.id]]({ ...v, ...Object.fromEntries(falta.map((i) => [i.id, x])) }); return r.total >= 9.5 - 1e-9 && r.min.every((m) => m.x >= m.min - 1e-9); };
    if (!passa(20)) return { x: Infinity, n: falta.length, peso };
    let a = 0, b = 20; if (passa(0)) b = 0; else for (let k = 0; k < 40; k++) { const m = (a + b) / 2; if (passa(m)) b = m; else a = m; }
    return { x: b, n: falta.length, peso };
  }
  const acima = (x) => nf(Math.ceil(x * 10 - 1e-6) / 10);
  function frasePreciso(u) {
    if (passou(provaDe(u))) return preciso(u)?.x === null ? '' : 'Já fizeste esta prova.';
    const q = preciso(u);
    if (!q || q.x === null || q.peso > 0.95) return '';
    if (q.x === 0) return 'Já tens o suficiente para passar.';
    if (q.x > 20) return 'Com estas notas, já não dá para passar na época normal.';
    return `Precisas de ${acima(q.x)} ${q.n === 1 ? 'nesta prova' : 'em tudo o que falta'} para passar.`;
  }
  const faltas = (a) => val('f:' + a.id) ?? a.absences;

  /* ---------- cadeiras, provas, tópicos ---------- */
  const uc = (id) => UCS.find((u) => u.id === id);
  const topico = (u, id) => u?.topicos.find((t) => t.id === id);
  function provas() {
    return UCS.map((u) => { const c = val('c:' + PROVA[u.id][0]) || {}; return { u, ...u.exame, d: c.date || u.exame.d, h: c.time || u.exame.h, local: c.location || u.exame.local, nota: c.note || '', id: PROVA[u.id][0] }; }).sort((a, b) => (a.d + a.h).localeCompare(b.d + b.h));
  }
  const provaDe = (u) => provas().find((p) => p.u === u);
  const passou = (p) => +data(p.d) + (+p.h.slice(0, 2) * 60 + +p.h.slice(3)) * 6e4 < Date.now();
  const recursos = () => UCS.map((u) => { const c = val('c:' + PROVA[u.id][1]) || {}; return { u, d: c.date || u.rec.d, h: c.time || u.rec.h, n: u.rec.n || '', nota: c.note || '', id: PROVA[u.id][1] }; }).sort((a, b) => a.d.localeCompare(b.d));

  /* Exercícios: os do site têm número; os pedidos ao Claude têm um id com letras e texto simples. */
  const NIVEIS = ['', 'Fácil', 'Médio', 'Exame'];
  const nivel = (e) => e.d || (e.k === 'ab' ? 2 : 1);
  function doClaude(u, t) {
    const p = `q:${u.id}.${t.id}.`;
    return Object.entries(saved.estudo).filter(([k, x]) => k.startsWith(p) && x.v && typeof x.v === 'object').map(([k, x]) => ({ id: k.slice(2), u, t, e: x.v, meu: 1 }));
  }
  const exercicios = (u, t) => [...t.ex.map((e, i) => ({ id: `${u.id}.${t.id}.${i}`, u, t, e })), ...doClaude(u, t)].sort((a, b) => nivel(a.e) - nivel(b.e));
  const todosEx = (u) => u.topicos.flatMap((t) => exercicios(u, t));
  function acha(id) {
    const [a, b, c] = id.split('.'), u = uc(a), t = topico(u, b);
    const e = t && (/^\d+$/.test(c) ? t.ex[+c] : val('q:' + id));
    return e ? { id, u, t, e, meu: /^\d+$/.test(c) ? 0 : 1 } : null;
  }
  const est = (id) => val('e:' + id);
  const conta = (l) => ({ n: l.length, certos: l.filter((x) => est(x.id) === 1).length, falhados: l.filter((x) => est(x.id) === 0).length });
  const estudado = (u, t) => val(`l:${u.id}.${t.id}`) === 1;
  const nEstudados = (u) => u.topicos.filter((t) => estudado(u, t)).length;

  /* ---------- tarefas do plano ---------- */
  const planoBase = () => (visita() && val('o:plano') === 1 ? [] : PLANO);
  function tarefas() {
    const l = [];
    for (const [d, ts] of planoBase()) ts.forEach((t, i) => { const id = t[5] || `${d}.${i}`, m = val('m:' + id); if (m !== 'x') l.push({ id, d: m || d, uc: t[0], top: t[1], min: t[2], txt: t[3], link: t[4], orig: d }); });
    for (const [k, x] of Object.entries(saved.estudo)) if (k.startsWith('x:') && x.v && uc(x.v.uc) && eData(x.v.d)) { const id = k.slice(2), m = val('m:' + id); if (m !== 'x') l.push({ id, ...x.v, d: m || x.v.d, min: Number(x.v.min) || 30, minha: 1 }); }
    return l.sort((a, b) => a.d.localeCompare(b.d));
  }
  const eTopico = (t) => Boolean(t.top && t.top !== 'treino' && topico(uc(t.uc), t.top));
  const feita = (t) => (val('t:' + t.id) ?? (!visita() && FEITAS.includes(t.id) ? 1 : eTopico(t) ? val(`l:${t.uc}.${t.top}`) : 0)) === 1;
  const nomeTarefa = (t) => (eTopico(t) ? topico(uc(t.uc), t.top).t : t.top === 'treino' ? 'Treino misto: volta ao que falhaste' : t.txt);
  function marcarTarefa(t, v, f = por) { f('t:' + t.id, v); if (eTopico(t)) f(`l:${t.uc}.${t.top}`, v); }
  function marcarTopico(u, t, v, f = por) { f(`l:${u.id}.${t.id}`, v); tarefas().filter((x) => x.uc === u.id && x.top === t.id).forEach((x) => f('t:' + x.id, v)); }
  const vivas = () => { const v = new Set(provas().filter((p) => !passou(p)).map((p) => p.u.id)); return tarefas().filter((t) => v.has(t.uc) && !feita(t)); };
  const atrasadas = () => vivas().filter((t) => t.d < hoje());
  function agora() {
    const h = hoje(), l = vivas(), px = provas().find((p) => !passou(p))?.u.id;
    return l.find((t) => t.d === h && t.uc === px) || l.find((t) => t.d === h) || l.find((t) => t.d < h) || l.find((t) => t.d > h);
  }
  /* Espalha os atrasos pelos dias com menos carga antes da prova respetiva, até ao limite por dia. A véspera só em último caso.
     Devolve quantas mudaram e os minutos que já não cabem: esses ficam em atraso, para a pessoa escolher o que cortar. */
  const LIMITE = 300;
  function redistribuir(f = por) {
    const h = hoje(), ps = provas(), carga = {}, prova = (t) => ps.find((p) => p.u.id === t.uc).d; let n = 0, sobra = 0;
    for (let d = h; d <= ultimo; d = maisDias(d, 1)) carga[d] = soma(tarefas().filter((t) => t.d === d && !feita(t)));
    for (const t of atrasadas().sort((a, b) => prova(a).localeCompare(prova(b)) || a.d.localeCompare(b.d))) {
      const cabe = Object.keys(carga).filter((d) => d < prova(t) && !ps.some((p) => p.d === d) && carga[d] + t.min <= LIMITE), bons = cabe.filter((d) => !ps.some((p) => maisDias(d, 1) === p.d)), l = bons.length ? bons : cabe;
      if (!l.length) { sobra += t.min; continue; }
      const d = l.reduce((a, b) => (carga[b] < carga[a] ? b : a));
      f('m:' + t.id, d); carga[d] += t.min; n++;
    }
    return { n, sobra };
  }
  const fraseAtrasos = ({ n, sobra }) => `${n === 1 ? '1 tarefa passou' : `${n} tarefas passaram`} para os próximos dias.${sobra ? ` ${horas(sobra)} já não cabem antes das provas, a ${LIMITE / 60} h por dia. Tira do plano o que puderes dispensar.` : ''}`;

  /* ---------- peças ---------- */
  const IC = {
    hoje: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4"/>', plano: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
    treino: '<path d="M4 12a8 8 0 1 0 2.5-5.8M4 4v4h4"/><path d="m9.5 12 2 2 3.5-4"/>', disciplinas: '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11"/>', provas: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>',
    notas: '<path d="M5 20V10M12 20V4M19 20v-7"/>', definicoes: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>', mais: '<path d="M5 12h.01M12 12h.01M19 12h.01"/>',
    pesquisar: '<circle cx="11" cy="11" r="6"/><path d="m20 20-4.5-4.5"/>', claude: '<path d="M5 5h14v11H11l-4 4v-4H5z"/>', fechar: '<path d="m6 6 12 12M18 6 6 18"/>', dashboard: '<rect x="4" y="4" width="7" height="9" rx="1.5"/><rect x="13" y="4" width="7" height="5" rx="1.5"/><rect x="13" y="11" width="7" height="9" rx="1.5"/><rect x="4" y="15" width="7" height="5" rx="1.5"/>', menu: '<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M10 5v14"/>', entrar: '<circle cx="8" cy="12" r="4"/><path d="M12 12h8M17 12v3"/>'
  };
  const ic = (n) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${IC[n]}</svg>`;
  const fora = (h, t, c = '') => `<a href="${E(h)}" target="_blank" rel="noopener" ${c ? `class="${c}"` : ''}>${t}</a>`;
  const sigla = (u) => `<span class="sig u-${u.id}">${u.sigla}</span>`;
  const barra = (p, rot) => `<div class="barra" role="img" aria-label="${rot}"><i style="width:${Math.round(p * 100)}%"></i></div>`;
  function botaoTarefa(t, c = 'bt') {
    if (eTopico(t)) return `<a class="${c}" href="#t-${t.uc}-${t.top}">Estudar</a>`;
    if (t.top === 'treino') return `<a class="${c}" href="#treino-${t.uc}">Treinar</a>`;
    return t.link && /^https:\/\//.test(t.link) ? fora(t.link, 'Abrir', c) : '';
  }
  function linhaTarefa(t) {
    const ok = feita(t), u = uc(t.uc), k = 'c-' + t.id.replace(/\W/g, '-');
    return `<li class="tarefa${ok ? ' ok' : ''}"><label for="${E(k)}"><input type="checkbox" id="${E(k)}" data-tarefa="${E(t.id)}" ${ok ? 'checked' : ''}><span>${sigla(u)} <span class="nome">${E(nomeTarefa(t))}</span><small>${horas(t.min)}${t.minha ? ', acrescentada' : t.d !== t.orig ? `, vinha de ${curta(t.orig)}` : ''}</small></span></label><span class="acoes">${botaoTarefa(t)}<button type="button" class="nu" data-mudar="${E(t.id)}" aria-label="Mudar ${E(nomeTarefa(t))}">${ic('mais')}</button></span></li>`;
  }
  const lista = (ts) => `<ul class="tarefas">${ts.map(linhaTarefa).join('')}</ul>`;
  const cartaoPin = (para, t = 'Escreve o teu PIN. A matéria, o plano e os exercícios não precisam dele.') => `<form class="pin" data-pin>${para ? `<h2>${para}</h2>` : ''}<p>${t}</p><div class="campo"><input type="password" id="pin" autocomplete="current-password" aria-label="PIN" required><button class="bt cheio">Abrir</button></div><label class="marca-pin"><input type="checkbox" id="pinL" checked> Não voltar a pedir neste aparelho</label><p class="erro" role="alert" hidden></p></form>`;

  const botaoEntrar = (c = 'bt') => `<button type="button" class="${c}" data-acao="entrar">Entrar com PIN</button>`;

  /* ---------- exercício ---------- */
  const mat = (el) => window.renderMathInElement?.(el, { delimiters: [{ left: '\\[', right: '\\]', display: true }, { left: '\\(', right: '\\)', display: false }], throwOnError: false });
  /* Texto do Claude: escapado primeiro, só depois um pouco de Markdown. As fórmulas ficam para o KaTeX. */
  function texto(s) {
    const guardado = [], poe = (h) => `\u0001${guardado.push(h) - 1}\u0001`;
    s = E(String(s).replace(/\u0001/g, ''))
      .replace(/```[\w+-]*\n?([\s\S]*?)(?:```|$)/g, (_, c) => poe(`<pre>${c.replace(/\n$/, '')}</pre>`))
      .replace(/\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)/g, (m) => poe(m)).replace(/`([^`\n]+)`/g, (_, c) => poe(`<code>${c}</code>`))
      .replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>').replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,;:!?]|$)/gm, '$1<em>$2</em>');
    const sai = []; let li = null;
    const fecha = () => { if (li) { sai.push(`</${li}>`); li = null; } };
    for (const bloco of s.split(/\n/)) {
      const l = bloco.trim(); let m;
      if (!l) { fecha(); continue; }
      if ((m = l.match(/^#{1,6}\s+(.*)/))) { fecha(); sai.push(`<h4>${m[1]}</h4>`); } else if ((m = l.match(/^(?:[-•]|\*)\s+(.*)/))) { if (li !== 'ul') { fecha(); sai.push('<ul>'); li = 'ul'; } sai.push(`<li>${m[1]}</li>`); } else if ((m = l.match(/^(\d+)[.)]\s+(.*)/))) { if (li !== 'ol') { fecha(); sai.push(`<ol start="${m[1]}">`); li = 'ol'; } sai.push(`<li>${m[2]}</li>`); } else { fecha(); sai.push(/^\u0001\d+\u0001$/.test(l) && /^<pre/.test(guardado[+l.slice(1, -1)]) ? l : `<p>${l}</p>`); }
    }
    fecha();
    let r = sai.join(''); for (let i = 0; i < 2; i++) r = r.replace(/\u0001(\d+)\u0001/g, (_, n) => guardado[+n]);
    return r;
  }
  const parte = (x, h) => (x.meu ? texto(h) : h);
  const semParagrafo = (h) => h.replace(/^<p>([\s\S]*)<\/p>$/, '$1');
  function exercicio(x, n, comTopico) {
    const { e, id } = x, v = est(id), rid = 'r-' + id.replace(/\W/g, '-');
    let c;
    if (e.k === 'mc') c = `<div class="ops">${e.o.map((o, j) => `<button type="button" data-op="${j}">${x.meu ? semParagrafo(texto(o)) : o}</button>`).join('')}</div>`;
    else if (e.k === 'num') c = `<form class="campo" data-num><input type="text" id="${rid}" autocomplete="off" aria-label="A tua resposta" placeholder="Só o número"><button class="bt cheio">Verificar</button></form><p class="erro" role="alert" hidden></p>`;
    else c = `${e.t ? `<details class="testes"><summary>Testes para colar por baixo da tua função</summary><pre>${E(e.t)}</pre><button type="button" class="bt" data-copiar>Copiar testes</button></details>` : ''}<button type="button" class="bt cheio" data-ver>Ver solução</button>`;
    return `<article class="ex" data-ex="${E(id)}"><header><b>${n}</b><span>${comTopico ? `${x.u.sigla}, ${x.t.t}` : NIVEIS[nivel(e)]}${x.meu ? ', feito com IA' : ''}</span><span class="est">${v === 1 ? '<span class="certo">Certo</span>' : v === 0 ? '<span class="rever">A rever</span>' : ''}</span></header>
      <div class="ler">${parte(x, e.q)}</div>${c}<div class="sol" role="group" aria-label="Solução" tabindex="-1" hidden></div><button type="button" class="pista" data-pista>${ic('claude')}<span>Pedir uma pista ao ${IA}</span></button></article>`;
  }
  function solucao(art, certo) {
    const x = acha(art.dataset.ex), s = $('.sol', art);
    s.innerHTML = `${certo === undefined ? '' : `<p class="${certo ? 'certo' : 'rever'}"><b>${certo ? 'Certo.' : 'Ainda não. Fica marcado para rever.'}</b></p>`}<div class="ler">${parte(x, x.e.s)}</div>${x.e.k === 'ab' ? '<div class="botoes"><button type="button" class="bt" data-auto="1">Acertei</button><button type="button" class="bt" data-auto="0">Falhei, quero rever</button></div>' : ''}`;
    s.hidden = false; mat(s); s.focus({ preventScroll: true }); $('.pista span', art).textContent = `Pedir ao ${IA} que explique melhor`;
  }
  function registar(art, ok) {
    por('e:' + art.dataset.ex, ok ? 1 : 0);
    $('.est', art).innerHTML = ok ? '<span class="certo">Certo</span>' : '<span class="rever">A rever</span>';
    const p = $('#placar');
    if (p) { const l = $$('[data-ex]').filter((a) => a.dataset.feito); art.dataset.feito = ok ? 1 : 0; if (!l.includes(art)) l.push(art); p.textContent = `${l.filter((a) => a.dataset.feito === '1').length} certas em ${l.length} respondidas.`; }
  }
  /* Aceita 2,5  5/2  k=5  x = -3  20 bytes. Devolve NaN se não houver um número. */
  function lerNum(s) {
    s = s.trim().replace(/−/g, '-').replace(/^[a-zA-Zλ]\w*\s*=\s*/, '').replace(/,/g, '.').replace(/\s*[a-zA-Zº%€]+$/, '').replace(/\s/g, '');
    const m = s.match(/^(-?\d*\.?\d+)\/(-?\d*\.?\d+)$/);
    return m ? m[1] / m[2] : /^-?(\d+\.?\d*|\.\d+)$/.test(s) ? Number(s) : NaN;
  }
  const COMO = { fp: 'Escreve no computador e sem IA, como na prova. Depois cola os testes.', ac: 'Resolve no papel. Os programas, confirma-os no MARS.', iei: 'Nas perguntas de terminal, experimenta o comando antes de ver a solução.' };

  /* ---------- vistas ---------- */
  const entregasVivas = (ate = 14) => (pessoal()?.assessments || []).filter((x) => { const n = x.date && dias(hoje(), x.date); return x.category === 'projeto' && !(val('d:' + x.id) ?? x.defaultDone) && x.date && n > -14 && n < ate; });
  function contagem(d, h) {
    const s = Math.max(0, Math.floor((+data(d) + (+h.slice(0, 2) * 60 + +h.slice(3)) * 6e4 - Date.now()) / 1000)), p = (n) => String(Math.floor(n)).padStart(2, '0');
    return `${s >= 86400 ? Math.floor(s / 86400) + ' d ' : ''}${p(s % 86400 / 3600)}:${p(s % 3600 / 60)}:${p(s % 60)}`;
  }
  const boasVindas = () => (visita() && val('o:ola') !== 1 ? `<div class="pin"><h2>Este espaço é teu</h2><p>Escreve as tuas notas, faltas, horário e entregas, e o site faz as contas. Fica tudo só neste aparelho e mais ninguém vê.</p><div class="botoes"><a class="bt cheio" href="#notas">Escrever as minhas notas</a><a class="bt" href="#horario">Pôr o meu horário</a><button type="button" class="bt" data-acao="ola">Percebi</button></div></div>` : '');
  function vDashboard() {
    const h = hoje(), ps = provas(), p = ps.find((x) => !passou(x)), a = agora(), dia = tarefas().filter((t) => t.d === h), feitas = dia.filter(feita).length;
    const linha = (u, d, nome, sub, acao) => `<li class="u-${u.id}"><time datetime="${d}"><b>${data(d).getDate()}</b> ${MES[data(d).getMonth()]}</time><div><span class="nome">${sigla(u)} ${E(nome)}</span><small>${E(sub)}</small></div>${acao}</li>`;
    const D = pessoal(), entregas = entregasVivas(D?.visita ? 400 : 14).map((x) => { const u = UCS.find((y) => NO_COFRE[y.id] === x.course), l = (x.links || []).find((y) => /^https:\/\//.test(y.url)); return [x.date, linha(u, x.date, x.title, x.date < h ? `O prazo acabou ${quando(x.date)}, por confirmar` : `Entrega ${quando(x.date)}`, `<span class="botoes">${l ? fora(l.url, 'Abrir', 'bt') : ''}<button type="button" class="bt" data-entregue="${E(x.id)}">Já entreguei</button></span>`)]; });
    const exames = ps.filter((x) => !passou(x)).map((x) => [x.d, linha(x.u, x.d, x.nome, `${maiusc(quando(x.d))}, às ${x.h}`, `<a class="bt" href="#uc-${x.u.id}-notas" aria-label="Ver a prova de ${x.u.sigla}">Ver</a>`)]);
    let notasH = `<article class="cartao larga">${cartaoPin('Média, faltas e notas')}</article>`, barrasH = '';
    if (D) {
      const tot = ps.map(({ u }) => [u, CONTAS[NO_COFRE[u.id]](notas(u)).total]), com = tot.filter((x) => x[1] !== null), m = com.length ? com.reduce((s, x) => s + x[1], 0) / com.length : null;
      const lancadas = UCS.flatMap((u) => { const v = notas(u); return Object.values(v).filter((x) => x !== null && x !== undefined); }).length, sim = !D.visita && UCS.some((u) => cofre.grades[NO_COFRE[u.id]].items.some((i) => simulada(i.id)));
      const ob = D.absences.filter((x) => x.mandatory), pior = ob.map((x) => [x, x.maxAllowed - faltas(x)]).sort((x, y) => x[1] - y[1]), lim = pior.filter((x) => x[1] <= 0), C = 2 * Math.PI * 42;
      const fr = !pior.length ? '' : lim.length ? lim.map(([x, r]) => `${UCS.find((u) => NO_COFRE[u.id] === x.course).sigla} ${E(x.turma || x.compType)}: ${faltas(x)} de ${x.maxAllowed}, ${r < 0 ? 'passaste o limite' : 'não podes faltar mais'}`).join('<br>') : 'Todas dentro do limite';
      notasH = `<article class="cartao"><header class="cab"><h2>Média e faltas</h2><a href="#notas">${D.visita ? 'Escrever' : 'Ver tudo'}</a></header><div class="anel"><svg viewBox="0 0 100 100" role="img" aria-label="Média ${m === null ? 'por calcular' : nf(m) + ' em 20'}"><circle cx="50" cy="50" r="42"/>${m === null ? '' : `<circle class="v" cx="50" cy="50" r="42" stroke-dasharray="${C * m / 20} ${C}"/>`}<text x="50" y="49">${m === null ? '–' : nf(m)}</text><text class="de" x="50" y="66">em 20</text></svg><dl><dt>Média até agora</dt><dd>${sim ? 'Inclui notas simuladas' : `${lancadas} ${lancadas === 1 ? 'nota' : 'notas'} ${D.visita ? (lancadas === 1 ? 'escrita por ti' : 'escritas por ti') : 'lançadas'}`}</dd><dt>Faltas</dt><dd class="${lim.length ? 'rever' : ''}">${fr}</dd></dl></div></article>`;
      barrasH = `<article class="cartao"><header class="cab"><h2>Notas por disciplina</h2><a href="#notas">${D.visita ? 'Escrever' : 'Simular'}</a></header><ul class="barras">${tot.map(([u, x]) => `<li class="u-${u.id}"><a href="#uc-${u.id}-notas" title="${u.nome}: ${x === null ? 'sem notas' : nf(x) + ' em 20'}. ${E(frasePreciso(u))}"><span>${u.sigla}</span><span class="calha"><i style="width:${x === null ? 0 : x * 5}%"></i></span><b>${x === null ? '–' : nf(x)}</b></a></li>`).join('')}</ul><p><small>O traço marca 9,5. ${D.visita ? 'As contas usam só as notas que escreveste.' : 'As notas são só do que já saiu.'}</small></p></article>`;
    }
    return `<div class="miolo dash"><header class="cab"><h1>Dashboard</h1>${cofre ? `<span>Dados de ${E(cofre.student.lastSync)}</span>` : ''}</header>${boasVindas()}
      <section class="agora"><p>Estudo de hoje: ${dia.length ? `${feitas} de ${dia.length} tarefas feitas` : 'sem tarefas'}</p><h2>${a ? E(nomeTarefa(a)) : tarefas().length ? 'Plano terminado' : 'Ainda não tens tarefas'}</h2><div class="botoes">${a ? botaoTarefa(a, 'bt cheio') : ''}<a class="bt" href="#hoje">Ir para o estudo</a>${a ? `<span>${uc(a.uc).sigla}, ${horas(a.min)}</span>` : ''}</div></section>
      <div class="grelha">
        ${p ? `<article class="cartao u-${p.u.id}"><header class="cab"><h2>Próxima prova</h2><a href="#uc-${p.u.id}-notas">Ver</a></header><p id="contagem" data-d="${p.d}" data-h="${p.h}" role="timer" aria-live="off">${contagem(p.d, p.h)}</p><p>${sigla(p.u)} ${p.nome}</p><p><small>${maiusc(longa(p.d))}, às ${p.h}. ${E(p.local)}</small></p></article>` : ''}
        ${notasH}
        <article class="cartao"><header class="cab"><h2>Época normal</h2><a href="#provas">Calendário</a></header><ul class="datas">${ps.map((x) => `<li class="u-${x.u.id}${passou(x) ? ' passada' : ''}"><a href="#uc-${x.u.id}-notas"><i></i><span>${x.u.sigla}</span><span>${mini(x.d)}, ${x.h}</span></a></li>`).join('')}</ul></article>
      </div>
      <div class="grelha duas"><article class="cartao"><header class="cab"><h2>Próximas entregas e exames</h2><a href="#plano">Plano</a></header><ul class="proximas">${[...entregas, ...exames].sort((x, y) => x[0].localeCompare(y[0])).map((x) => x[1]).join('') || '<li>Está tudo feito.</li>'}</ul>${D?.visita ? '<button type="button" class="bt" data-novo="entrega">Acrescentar entrega</button>' : ''}</article>
      <div class="pilha">${barrasH}<article class="cartao"><h2>Atalhos</h2><ul class="menu">${[['horario', 'Horário do semestre', 'provas'], ['notas', 'Notas e faltas', 'notas'], ['disciplinas', 'Disciplinas e ficheiros', 'disciplinas']].map(([l, n, i]) => `<li><a href="#${l}">${ic(i)}<span class="nome">${n}</span></a></li>`).join('')}</ul></article></div></div></div>`;
  }
  function vHoje() {
    const h = hoje(), ps = provas(), p = ps.find((x) => !passou(x)), ts = tarefas(), dia = ts.filter((t) => t.d === h), atr = atrasadas(), a = agora();
    if (!p) return `<section class="faixa"><div class="miolo"><h1>Época normal terminada</h1><p>A matéria e o treino continuam aqui para os recursos.</p></div></section><div class="miolo"><h2>Recursos</h2>${listaRecursos()}${progresso()}</div>`;
    const n = dias(h, p.d), max = Math.max(1, ...PLANO.map(([d]) => soma(ts.filter((t) => t.d === d))));
    const barras = PLANO.map(([d]) => {
      const e = ps.find((x) => x.d === d), l = ts.filter((t) => t.d === d), ok = l.length && l.every(feita), r = `${curta(d)}: ${e ? `prova de ${e.u.sigla}, ` : ''}${l.length ? horas(soma(l)) + ' de estudo' : 'sem estudo'}${ok ? ', feito' : ''}`;
      return `<a href="#dia-${d}" class="${e ? 'pv' : ''}${ok ? ' feito' : ''}${d === h ? ' hoje' : ''}" title="${r}" aria-label="${r}">${e ? `<b>${e.u.sigla.replace('Cálculo I-C', 'Cálculo')}</b>` : ''}<i style="height:${Math.max(2, Math.round(100 * soma(l) / max))}%"></i><span>${data(d).getDate()}</span></a>`;
    }).join('');
    const falta = dia.filter((t) => !feita(t)), nota = planoBase().find((x) => x[0] === h)?.[2];
    const entregas = entregasVivas();
    return `<section class="faixa u-${p.u.id}"><div class="miolo"><h1>${n === 0 ? `Hoje é a prova de ${p.u.sigla}` : `${n === 1 ? 'Falta 1 dia' : `Faltam ${n} dias`} para ${p.u.sigla}`}</h1><p>${maiusc(longa(p.d))}, às ${p.h}. ${frasePreciso(p.u)}</p><div class="carga" role="group" aria-label="Horas de estudo por dia até às provas">${barras}</div></div></section>
    <div class="miolo">
      ${a ? `<section class="agora u-${a.uc}"><p>${a.d === h ? 'Começa por aqui' : a.d < h ? 'Hoje está feito. Ficou para trás:' : `Hoje está feito. A seguir, ${quando(a.d)}:`}</p><h2>${E(nomeTarefa(a))}</h2><div class="botoes">${botaoTarefa(a, 'bt cheio grande') || ''}<span>${uc(a.uc).sigla}, ${horas(a.min)}</span></div></section>` : ''}
      ${boasVindas()}
      ${entregas.map((x) => { const u = UCS.find((y) => NO_COFRE[y.id] === x.course), l = (x.links || []).find((y) => /^https:\/\//.test(y.url)); return `<div class="alerta"><p><b>${u.sigla}: ${E(x.title)}</b><br>${x.date < h ? `O prazo acabou ${quando(x.date)} e está por confirmar.` : `O prazo é ${quando(x.date)}.`}</p><div class="botoes">${l ? fora(l.url, 'Abrir', 'bt') : ''}<button type="button" class="bt" data-entregue="${E(x.id)}">Já está entregue</button></div></div>`; }).join('')}
      <section><header class="cab"><h2>${dia.length ? 'Hoje' : 'Hoje não tens tarefas'}</h2>${dia.length ? `<span>${falta.length ? `faltam ${horas(soma(falta))}` : 'tudo feito'}</span>` : ''}</header>${nota ? `<p>${nota}</p>` : ''}${dia.length ? lista(dia) : ''}
      <div class="botoes"><button type="button" class="bt" data-acao="nova">Acrescentar tarefa</button><a class="bt" href="#plano">Ver o plano todo</a></div></section>
      ${atr.length ? `<section><header class="cab"><h2>Em atraso</h2><span>${horas(soma(atr))}</span></header>${lista(atr)}<div class="botoes"><button type="button" class="bt cheio" data-acao="redistribuir">Passar para os próximos dias</button></div></section>` : h >= PLANO[0][0] ? '<p class="emdia">Estás em dia com o plano.</p>' : ''}
      ${progresso()}</div>`;
  }
  const progresso = () => `<section><h2>Como vais em cada disciplina</h2>${linhasUC()}</section>`;
  const linhasUC = () => `<ul class="ucs">${provas().map(({ u, d }) => { const c = conta(todosEx(u)), t = nEstudados(u); return `<li class="u-${u.id}"><a href="#uc-${u.id}"><b>${u.sigla}</b><span class="nome">${u.nome}</span><span class="quando">${curta(d)}</span>${barra(t / u.topicos.length, `${t} de ${u.topicos.length} tópicos estudados`)}<small>${t} de ${u.topicos.length} tópicos, ${c.certos} de ${c.n} exercícios certos</small></a></li>`; }).join('')}</ul>`;

  let planoUC = '';
  function vPlano(alvo) {
    const h = hoje(), ps = provas().filter((p) => !planoUC || p.u.id === planoUC), ts = tarefas().filter((t) => !planoUC || t.uc === planoUC), total = soma(ts), feito = soma(ts.filter(feita)), atr = atrasadas();
    const datas = [...new Set([...PLANO.map((x) => x[0]), ...ts.map((t) => t.d)])].sort().filter((d) => !planoUC || d === alvo || ts.some((t) => t.d === d) || ps.some((p) => p.d === d));
    const dia = (d) => { const l = ts.filter((t) => t.d === d), n = planoBase().find((x) => x[0] === d)?.[2]; return `<section class="dia" id="dia-${d}"><header class="cab"><h2>${d === h ? 'Hoje, ' : ''}${longa(d)}</h2><span>${l.length ? horas(soma(l)) : ''}</span></header>${ps.filter((p) => p.d === d).map((p) => `<a class="prova u-${p.u.id}" href="#uc-${p.u.id}-notas"><b>Prova de ${p.u.sigla}, às ${p.h}</b></a>`).join('')}${n && !planoUC ? `<p>${n}</p>` : ''}${l.length ? lista(l) : ''}</section>`; };
    const passados = datas.filter((d) => d < h);
    return `<div class="miolo"><h1>Plano até 20 de janeiro</h1><p>Já fizeste ${horas(feito)} de ${horas(total)}. ${visita() ? (val('o:plano') === 1 ? 'Este plano é só teu: acrescenta o que queres estudar.' : 'É um plano sugerido: muda, tira ou acrescenta o que quiseres. O que fizeres fica só neste aparelho.') : 'A próxima prova vem sempre à frente e nas vésperas não há matéria nova.'}</p>${barra(total ? feito / total : 0, 'Parte do plano já feita')}
      <div class="botoes"><button type="button" class="bt" data-acao="nova">Acrescentar tarefa</button>${visita() ? `<button type="button" class="bt" data-acao="trocarPlano">${val('o:plano') === 1 ? 'Voltar ao plano sugerido' : 'Começar com um plano vazio'}</button>` : ''}${atr.length ? `<button type="button" class="bt cheio" data-acao="redistribuir">Passar os atrasos (${horas(soma(atr))}) para os próximos dias</button>` : ''}</div>
      <div class="seg" role="group" aria-label="Disciplina"><button type="button" data-plano="" aria-pressed="${!planoUC}">Todas</button>${provas().map(({ u }) => `<button type="button" data-plano="${u.id}" aria-pressed="${planoUC === u.id}">${u.sigla}</button>`).join('')}</div>
      ${passados.length ? `<details class="passados" ${alvo && alvo < h ? 'open' : ''}><summary>Dias anteriores (${passados.length})</summary>${passados.map(dia).join('')}</details>` : ''}${datas.filter((d) => d >= h).map(dia).join('')}</div>`;
  }

  const filtro = { est: 'fazer', top: '', niv: '', n: 8 };
  function topoUC(u, aba) {
    const p = provaDe(u), f = frasePreciso(u), L = [['', 'Matéria'], ['exercicios', 'Exercícios'], ['ficheiros', 'Ficheiros'], ['notas', 'Prova<span class="so-pc"> e notas</span>']];
    return `<section class="faixa baixa u-${u.id}"><div class="miolo"><h1>${u.nome}</h1><p>${p.nome} ${p.d >= hoje() ? quando(p.d) + ', ' : ''}${longa(p.d)}, às ${p.h}. ${f}</p></div></section><nav class="abas u-${u.id}" aria-label="${u.sigla}"><div class="miolo">${L.map(([k, n]) => `<a href="#uc-${u.id}${k ? '-' + k : ''}" ${k === aba ? 'aria-current="page"' : ''}>${n}</a>`).join('')}</div></nav>`;
  }
  /* Resumos feitos para o site: PDF e vídeo. Na página privada abrem no endereço do GitHub. */
  const RESUMOS = { algaa: { f: 'alga-a', pag: 24, min: 11, caps: [['1. Matrizes e sistemas', 25], ['2. Espaços vetoriais', 148], ['3. Determinantes', 210], ['4. Geometria e projeções', 316], ['5. Valores próprios e cónicas', 402], ['6. Aplicações lineares', 573]] } };
  const urlResumo = (r, x) => (NO_CLAUDE ? 'https://warmoxe.github.io/ua-hub/' : '') + `resumos/${r.f}-${x}`;
  const botaoPDF = (r) => fora(urlResumo(r, 'resumo.pdf'), `Resumo em PDF, ${r.pag} páginas`, 'bt');
  const atalhoResumo = (u) => { const r = RESUMOS[u.id]; return r ? `<div class="botoes">${botaoPDF(r)}<a class="bt" href="#uc-${u.id}-ficheiros">Vídeo, ${r.min} minutos</a></div>` : ''; };
  const secResumo = (u) => { const r = RESUMOS[u.id]; return r ? `<section class="resumo"><h2>Resumo de toda a matéria</h2>${NO_CLAUDE ? `<div class="botoes">${botaoPDF(r)}${fora(urlResumo(r, 'video.mp4'), `Vídeo, ${r.min} minutos`, 'bt')}</div>` : `<video id="vResumo" controls playsinline preload="none" poster="${urlResumo(r, 'capa.jpg')}" src="${urlResumo(r, 'video.mp4')}" aria-label="Vídeo com o resumo de ${u.sigla}"></video><div class="caps" role="group" aria-label="Saltar para um capítulo do vídeo">${r.caps.map(([n, s]) => `<button type="button" class="bt" data-cap="${s}">${n}</button>`).join('')}</div><div class="botoes">${botaoPDF(r)}</div>`}</section>` : ''; };
  document.addEventListener('click', (ev) => { const b = ev.target.closest('[data-cap]'), v = b && $('#vResumo'); if (!v) return; const ir = () => { v.currentTime = +b.dataset.cap; v.play().catch(() => {}); }; if (v.readyState) ir(); else { v.addEventListener('loadedmetadata', ir, { once: true }); v.load(); } });
  const ABAS = {
    ''(u) {
      const s = u.topicos.find((t) => !estudado(u, t));
      return `${s ? `<section class="agora"><p>Continua em</p><h2>${s.t}</h2><div class="botoes"><a class="bt cheio grande" href="#t-${u.id}-${s.id}">Estudar</a></div></section>` : '<p class="emdia">Já estudaste os tópicos todos. Agora é treinar e fazer testes antigos.</p>'}${atalhoResumo(u)}
      <ol class="topicos">${u.topicos.map((t) => { const c = conta(exercicios(u, t)); return `<li class="${estudado(u, t) ? 'ok' : ''}"><a href="#t-${u.id}-${t.id}"><span class="nome">${t.t}</span><small>${estudado(u, t) ? 'Estudado. ' : ''}${c.certos} de ${c.n} exercícios certos${c.falhados ? `, ${c.falhados} a rever` : ''}${t.c ? '' : '. Escrito pelo programa, sem slides publicados'}</small></a></li>`; }).join('')}</ol>`;
    },
    exercicios(u) {
      const todos = todosEx(u).filter((x) => (!filtro.top || x.t.id === filtro.top) && (!filtro.niv || nivel(x.e) === +filtro.niv)), c = conta(todos);
      const E3 = [['fazer', 'Por fazer', c.n - c.certos - c.falhados], ['falhados', 'A rever', c.falhados], ['certos', 'Certos', c.certos], ['todos', 'Todos', c.n]];
      const l = todos.filter((x) => { const v = est(x.id); return filtro.est === 'todos' || (filtro.est === 'fazer' ? v !== 0 && v !== 1 : filtro.est === 'falhados' ? v === 0 : v === 1); });
      return `<div class="filtros"><div class="seg" role="group" aria-label="Estado">${E3.map(([k, n, q]) => `<button type="button" data-est="${k}" aria-pressed="${filtro.est === k}">${n} <span>${q}</span></button>`).join('')}</div>
        <label>Tópico <select id="fTop"><option value="">Todos</option>${u.topicos.map((t) => `<option value="${t.id}" ${filtro.top === t.id ? 'selected' : ''}>${t.t}</option>`).join('')}</select></label><label>Nível <select id="fNiv"><option value="">Todos</option>${[1, 2, 3].map((i) => `<option value="${i}" ${+filtro.niv === i ? 'selected' : ''}>${NIVEIS[i]}</option>`).join('')}</select></label></div>
        <div class="botoes"><a class="bt" href="#treino-${u.id}">Treino misto de 8 perguntas</a></div>
        ${l.length ? l.slice(0, filtro.n).map((x, i) => exercicio(x, i + 1, true)).join('') : `<p class="vazio">${filtro.est === 'falhados' ? 'Nada para rever com estes filtros.' : 'Não há exercícios com estes filtros.'}</p>`}
        ${l.length > filtro.n ? `<button type="button" class="bt cheio" data-acao="maisEx">Mostrar mais (${l.length - filtro.n})</button>` : ''}`;
    },
    ficheiros(u) {
      return `${secResumo(u)}<p>${RESUMOS[u.id] ? 'Os ficheiros da cadeira abrem' : 'Abrem'} no e-learning, com o teu login da UA. Se pedir para entrares, entra e volta a carregar na ligação.</p>${FICHEIROS[u.id].map(([g, l]) => `<section><h2>${g}</h2><ul class="fich">${l.map(([n, h, t = '']) => `<li>${fora(h, `<span class="nome">${n.replace(/\.pdf$/, '')}</span>`)}<small>${t.split(' ').filter(Boolean).map((k) => `<a href="#t-${u.id}-${k}">${topico(u, k).t}</a>`).join(', ')}</small></li>`).join('')}</ul></section>`).join('')}<p>${fora(u.links[0][1], 'Página da cadeira no e-learning', 'bt')}</p>`;
    },
    notas(u) {
      const p = provaDe(u), r = recursos().find((x) => x.u === u), c = cofre?.courses[NO_COFRE[u.id]];
      return `<section><header class="cab"><h2>${p.nome}</h2><button type="button" class="bt" data-editar="${p.id}">Editar</button></header><dl class="dados"><dt>Quando</dt><dd>${longa(p.d)}, às ${p.h}</dd><dt>Onde</dt><dd>${E(p.local)}</dd><dt>Regras</dt><dd>${u.exame.regras}</dd>${p.nota ? `<dt>A tua nota</dt><dd>${E(p.nota)}</dd>` : ''}<dt>Recurso</dt><dd>${longa(r.d)}, às ${r.h}${r.n}</dd>${c ? `<dt>Tirar dúvidas</dt><dd>${E(c.ot)}<br><small>É o horário do semestre: confirma antes de ires.</small></dd><dt>Docentes</dt><dd>${E(c.coordinator)}</dd>` : ''}</dl></section>${pessoal() ? painelNotas(u) + painelFaltas(u) : cartaoPin('Notas e faltas')}`;
    }
  };
  const vUC = (u, aba) => topoUC(u, aba) + `<div class="miolo u-${u.id}">${ABAS[aba](u)}</div>`;

  const partes = {}; // partes da aula abertas, para não fecharem quando a página se redesenha
  document.addEventListener('toggle', (ev) => { const n = ev.target.dataset?.n; if (n) partes[n] = ev.target.open; }, true);
  function vTopico(u, t) {
    const s = u.topicos[u.topicos.indexOf(t) + 1], fs = FICHEIROS[u.id].flatMap(([g, l]) => l.filter((x) => (x[2] || '').split(' ').includes(t.id)).map((x) => [g, ...x])), l = exercicios(u, t);
    return `<article class="miolo topico u-${u.id}"><p class="volta"><a href="#uc-${u.id}">${u.nome}</a></p><h1>${t.t}</h1><p class="fonte">${t.c ? 'Fonte: ' : 'A confirmar. '}${t.f}</p>
      ${fs.length ? `<details class="fontes"><summary>Slides e fichas deste tópico (${fs.length})</summary><ul class="fich">${fs.map(([, n, h]) => `<li>${fora(h, `<span class="nome">${n.replace(/\.pdf$/, '')}</span>`)}</li>`).join('')}</ul></details>` : ''}
      ${t.a ? `<h2>Aprender do zero</h2><p>${t.a.length} partes curtas. Abre uma de cada vez e refaz os exemplos no papel.</p><div class="aula">${t.a.map(([n, h], i) => `<details data-n="${u.id}.${t.id}.${i}"${(partes[`${u.id}.${t.id}.${i}`] ?? !i) ? ' open' : ''}><summary>${i + 1}. ${n}</summary><div class="ler">${h}</div>${t.a[i + 1] ? `<button type="button" class="bt" data-parte="${i + 1}">Parte seguinte: ${t.a[i + 1][0]}</button>` : ''}</details>`).join('')}</div>` : ''}
      <h2>${t.a ? 'Resumo para rever' : 'O essencial'}</h2><div class="ler">${t.r}</div><button type="button" class="pista" data-explica>${ic('claude')}<span>Pedir ao ${IA} que explique isto passo a passo</span></button>
      <h2>Exemplo resolvido</h2><div class="ler exemplo">${t.x}</div>
      <h2>Exercícios</h2><p>${COMO[u.id] || 'Tenta no papel antes de abrir a solução.'} Vão do mais fácil ao nível de exame.</p>${l.map((x, i) => exercicio(x, i + 1)).join('')}
      <button type="button" class="pista" data-maisex>${ic('claude')}<span>Pedir ao ${IA} mais exercícios como estes</span></button>
      <footer class="botoes"><button type="button" class="bt cheio" id="estudado" data-estudado aria-pressed="${estudado(u, t)}">${estudado(u, t) ? 'Estudado. Desmarcar' : 'Marcar como estudado'}</button>${s ? `<a class="bt" href="#t-${u.id}-${s.id}">Seguinte: ${s.t}</a>` : `<a class="bt" href="#uc-${u.id}">Voltar a ${u.sigla}</a>`}</footer></article>`;
  }

  let sorteios = {};
  function vTreino(id, modo) {
    const base = (id ? [uc(id)] : UCS).flatMap(todosEx).filter((x) => (modo === 'falhados' ? est(x.id) === 0 : modo === 'exame' ? nivel(x.e) === 3 : true));
    const k = `${id}|${modo}`; // o mesmo sorteio até mudares de treino ou pedires outras
    sorteios[k] ||= base.map((x) => [est(x.id) === 0 ? 0 : est(x.id) === 1 ? 2 : 1, Math.random(), x.id]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, 8).map((x) => x[2]);
    const l = sorteios[k].map(acha).filter(Boolean);
    const liga = (i, m) => '#' + ['treino', i, m].filter(Boolean).join('-');
    return `<div class="miolo"><h1>Treino</h1><p>Oito perguntas de cada vez. Aparecem primeiro as que falhaste e depois as que ainda não fizeste.</p>
      <div class="filtros"><div class="seg" role="group" aria-label="Disciplina"><a href="${liga('', modo)}" ${id ? '' : 'aria-current="true"'}>Todas</a>${provas().map(({ u }) => `<a href="${liga(u.id, modo)}" ${id === u.id ? 'aria-current="true"' : ''}>${u.sigla}</a>`).join('')}</div>
      <div class="seg" role="group" aria-label="Tipo de treino">${[['', 'Misto'], ['falhados', 'Só o que falhei'], ['exame', 'Nível de exame']].map(([m, n]) => `<a href="${liga(id, m)}" ${(modo || '') === m ? 'aria-current="true"' : ''}>${n}</a>`).join('')}</div></div>
      ${l.length ? l.map((x, i) => exercicio(x, i + 1, true)).join('') + `<p id="placar" role="status"></p>${base.length > 8 ? '<button type="button" class="bt cheio" data-acao="outras">Outras oito</button>' : ''}` : `<p class="vazio">Não tens perguntas para rever${id ? ` em ${uc(id).sigla}` : ''}. Faz um treino misto primeiro.</p>`}</div>`;
  }

  const listaRecursos = () => `<ul class="provas">${recursos().map((r) => `<li class="u-${r.u.id}"><time datetime="${r.d}"><b>${data(r.d).getDate()}</b>${MES[data(r.d).getMonth()]}</time><div><h3>${r.u.nome}</h3><p>${fmt(r.d, { weekday: 'long' })}, às ${r.h}${r.n}</p>${r.nota ? `<p>${E(r.nota)}</p>` : ''}</div><button type="button" class="bt" data-editar="${r.id}">Editar</button></li>`).join('')}</ul>`;
  const curto = (u) => ({ algaa: 'ALGA', cic: 'CIC' })[u.id] || u.sigla;
  function calendario() {
    const ps = provas(), rs = recursos(), cel = [];
    for (let d = '2026-12-28'; d <= '2027-02-07'; d = maisDias(d, 1)) { const p = ps.filter((x) => x.d === d), r = rs.filter((x) => x.d === d); cel.push(`<td class="${d === hoje() ? 'hoje' : ''}"><span>${data(d).getDate() === 1 || d === '2026-12-28' ? mini(d) : data(d).getDate()}</span>${p.map((x) => `<a class="p u-${x.u.id}" href="#uc-${x.u.id}-notas">${curto(x.u)}</a>`).join('')}${r.map((x) => `<a class="r u-${x.u.id}" href="#uc-${x.u.id}-notas">${curto(x.u)}<i> rec.</i></a>`).join('')}</td>`); }
    return `<table class="cal"><caption>Provas e recursos</caption><thead><tr>${['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'].map((x) => `<th scope="col">${x}</th>`).join('')}</tr></thead><tbody>${Array.from({ length: cel.length / 7 }, (_, i) => `<tr>${cel.slice(i * 7, i * 7 + 7).join('')}</tr>`).join('')}</tbody></table>`;
  }
  const vProvas = () => `<div class="miolo"><h1>Provas</h1><ul class="provas">${provas().map((p) => `<li class="u-${p.u.id}${passou(p) ? ' passada' : ''}"><time datetime="${p.d}"><b>${data(p.d).getDate()}</b>${MES[data(p.d).getMonth()]}</time><div><h3><a href="#uc-${p.u.id}-notas">${p.u.nome}</a></h3><p>${p.nome}, ${fmt(p.d, { weekday: 'long' })} às ${p.h}, ${quando(p.d)}. ${frasePreciso(p.u)}</p><p class="onde">${E(p.local)}</p>${p.nota ? `<p>${E(p.nota)}</p>` : ''}</div><button type="button" class="bt" data-editar="${p.id}">Editar</button></li>`).join('')}</ul>
    ${calendario()}<details class="passados"><summary>Recursos, se forem precisos</summary>${listaRecursos()}</details>${NO_CLAUDE ? '' : '<div class="botoes"><button type="button" class="bt" data-acao="ics">Passar para o calendário do telemóvel (.ics)</button></div>'}</div>`;

  function painelNotas(u) {
    const vis = visita(), g = pessoal().grades[NO_COFRE[u.id]], v = notas(u), r = CONTAS[NO_COFRE[u.id]](v), sim = g.items.some((i) => simulada(i.id));
    return `<section class="painel u-${u.id}" data-painel="${u.id}"><header class="cab"><h2>Notas</h2>${r.total === null ? '' : `<span class="total">${nf(r.total)}<small>${vis ? 'com as notas que escreveste' : sim ? 'com as tuas simulações' : 'com o que já saiu'}</small></span>`}</header>
      <p>${frasePreciso(u)} ${vis ? 'Escreve as notas que já tens. Deixa vazio o que ainda falta.' : 'Escreve uma nota para veres o que acontece.'}</p>
      <ul class="notas">${g.items.map((i) => `<li><label for="n-${E(i.id)}"><span class="nome">${E(i.label.replace(/ \((?:\d|18|12).*$/, ''))}</span><small>vale ${nf(i.weight * 100, i.weight * 100 % 1 ? 1 : 0)}%${vis ? '' : `, ${simulada(i.id) ? 'simulada' : i.status === 'published' ? 'lançada' : i.status === 'provisional' ? 'provisória' : 'por lançar'}`}</small></label><input type="text" inputmode="decimal" id="n-${E(i.id)}" data-nota="${E(i.id)}" value="${v[i.id] === null || v[i.id] === undefined ? '' : String(v[i.id]).replace('.', ',')}" placeholder="–"></li>`).join('')}</ul>
      ${r.min.map((m) => `<p class="${m.ok ? 'certo' : 'rever'}">${m.rot}: ${nf(m.x)}, ${m.ok ? 'acima' : 'abaixo'} do mínimo de ${nf(m.min)}.</p>`).join('')}<div class="botoes">${sim ? `<button type="button" class="bt" data-limpar="${u.id}">${vis ? 'Apagar estas notas' : 'Voltar às notas reais'}</button>` : ''}${/^https:\/\//.test(g.pautaUrl) ? fora(g.pautaUrl, E(g.pautaLabel), 'bt') : ''}</div></section>`;
  }
  function painelFaltas(u) {
    const vis = visita(), l = pessoal().absences.filter((a) => a.course === NO_COFRE[u.id]);
    return `<section class="painel u-${u.id}"><h2>Faltas</h2><ul class="notas">${l.map((a) => { const n = faltas(a), m = a.maxAllowed - n; return `<li><div><span class="nome">${[a.compType, a.turma].filter(Boolean).map(E).join(', ')}</span><small class="${a.mandatory && m < 0 ? 'rever' : ''}">${!a.mandatory ? 'Não reprovas por faltas.' : m < 0 ? `Passaste o limite de ${a.maxAllowed}.` : m === 0 ? `Estás no limite de ${a.maxAllowed}.` : `O limite é ${a.maxAllowed}.`}${a.dates.length ? ` Dias: ${a.dates.map((d) => E(d.date)).join(', ')}.` : ''}</small></div><span class="passo"><button type="button" data-falta="${E(a.id)}" data-n="-1" aria-label="Menos uma falta em ${E(a.turma || a.compType)}">−</button><b>${n}</b><button type="button" data-falta="${E(a.id)}" data-n="1" aria-label="Mais uma falta em ${E(a.turma || a.compType)}">+</button>${vis ? `<button type="button" data-turma="${a.id}" aria-label="Mudar turma e limite, ${u.sigla} ${E(a.compType)}">${ic('mais')}</button>` : ''}</span></li>`; }).join('')}</ul>${vis ? '<p><small>Os limites são os que conhecemos para o regime normal. Confirma os teus e muda-os nos três pontos.</small></p>' : ''}</section>`;
  }
  const vNotas = () => `<div class="miolo"><h1>Notas e faltas</h1>${pessoal() ? `<p>${visita() ? 'Escreve as tuas notas e faltas. Ficam só neste aparelho e mais ninguém as vê.' : `Dados do e-learning e do PACO de ${E(cofre.student.lastSync)}. As notas que escreveres aqui são simulações e ficam só neste aparelho.`}</p>${provas().map(({ u }) => `<h2 class="grande">${u.nome}</h2>${painelNotas(u)}${painelFaltas(u)}`).join('')}` : cartaoPin('Precisas do PIN')}</div>`;
  const vHorario = () => `<div class="miolo"><h1>Horário do semestre</h1>${visita() ? '<p>Põe aqui as tuas aulas. Ficam só neste aparelho.</p><div class="botoes"><button type="button" class="bt cheio" data-novo="aula">Acrescentar aula</button></div>' : ''}${pessoal() ? pessoal().weeklySchedule.map((d) => `<section><h2>${E(d.day)}</h2>${d.slots.length ? `<ul class="notas">${d.slots.map((s) => { const u = UCS.find((x) => NO_COFRE[x.id] === s.course); return `<li><div><span class="nome">${E(s.time)}</span><small>${sigla(u)} ${s.id ? [s.turma, s.room && `sala ${s.room}`].filter(Boolean).map(E).join(', ') : `${E(s.turma)}, sala ${E(s.room)}`}</small></div>${s.id ? `<button type="button" class="nu" data-tirar="a:${s.id}" aria-label="Tirar a aula de ${u.sigla}, ${E(d.day)} às ${E(s.time)}">${ic('fechar')}</button>` : ''}</li>`; }).join('')}</ul>` : '<p>Sem aulas.</p>'}</section>`).join('') : cartaoPin('Precisas do PIN')}</div>`;
  const vDisciplinas = () => `<div class="miolo"><h1>Disciplinas</h1><p>Por ordem de prova.</p>${linhasUC()}</div>`;
  const vMais = () => `<div class="miolo"><h1>Mais</h1><ul class="menu">${[['dashboard', 'Dashboard', 'Contagem, média, faltas e entregas'], ['provas', 'Provas', 'Datas, salas e recursos'], ['notas', 'Notas e faltas', 'O que precisas para passar'], ['horario', 'Horário do semestre', 'Turmas e salas'], ['definicoes', 'Definições', 'Aspeto, PIN e progresso']].map(([h, n, s]) => `<li><a href="#${h}">${ic(IC[h] ? h : 'provas')}<span class="nome">${n}</span><small>${s}</small></a></li>`).join('')}</ul>${visita() ? `<div class="botoes">${botaoEntrar()}</div>` : ''}</div>`;
  let sincronia = '';
  function vDefinicoes() {
    const op = (k, l, a) => `<div class="seg" role="group">${l.map(([v, n]) => `<button type="button" data-def="${k}" data-v="${v}" aria-pressed="${a === v}">${n}</button>`).join('')}</div>`;
    return `<div class="miolo"><h1>Definições</h1><section><h2>Aspeto</h2><p>Fundo</p>${op('tema', [['auto', 'Automático'], ['light', 'Claro'], ['dark', 'Escuro']], saved.tema || 'auto')}<p>Tamanho da letra</p>${op('letra', [['normal', 'Normal'], ['grande', 'Grande'], ['enorme', 'Muito grande']], saved.letra || 'normal')}</section>
      ${visita() ? `<section><h2>Os teus dados</h2><p>Estás como visitante. As notas, as faltas, o horário e o progresso que escreveres ficam só neste aparelho.</p><div class="botoes"><button type="button" class="bt" data-acao="apagarVisita">Apagar os meus dados deste aparelho</button></div></section><section><h2>Entrar</h2><p>Só para quem fez o site. Se estás de visita, não precisas.</p>${botaoEntrar()}</section>` : `<section><h2>PIN</h2>${cofre ? `<p>As notas e as faltas estão abertas neste aparelho.</p><button type="button" class="bt" data-acao="trancar">${NO_CLAUDE ? 'Fechar e pedir o PIN outra vez' : 'Sair e pedir o PIN outra vez'}</button>` : cartaoPin('Abrir notas e faltas')}</section>`}
      ${window.HubClaude?.definicoes?.() || ''}
      <section><h2>Progresso</h2><p id="sincronia">${sincronia || 'O progresso fica guardado neste aparelho. Para o levares para outro, copia o código aqui e cola-o lá.'}</p><div class="botoes"><button type="button" class="bt" data-acao="exportar">Copiar o meu progresso</button><button type="button" class="bt" data-acao="importar">Colar progresso de outro aparelho</button></div></section>
      <section><h2>Outros</h2><ul class="menu"><li><a href="#horario">${ic('provas')}<span class="nome">Horário do semestre</span></a></li></ul><p>Os resumos e os exercícios foram escritos pelo Claude a partir das matérias das cadeiras. Se algo não bater certo com os slides, valem os slides.</p></section></div>`;
  }

  /* ---------- rotas ---------- */
  const PAGINAS = ['dashboard', 'plano', 'provas', 'notas', 'horario', 'definicoes', 'mais', 'disciplinas'];
  function rota(end = location.hash.slice(1)) {
    let r = end.replace(/%2F/gi, '/').replace(/^estudo\/?/, '').replace(/^d-(?=\d)/, 'dia-') || 'hoje', m;
    if ((m = r.match(/^dia-(\d{4}-\d\d-\d\d)$/))) return { v: 'plano', dia: m[1] };
    if ((m = r.match(/^uc-(\w+?)(?:-(exercicios|ficheiros|notas))?$/)) && uc(m[1])) return { v: 'uc', u: uc(m[1]), aba: m[2] || '' };
    if ((m = r.match(/^t-(\w+)-(\w+)$/)) && topico(uc(m[1]), m[2])) return { v: 'topico', u: uc(m[1]), t: topico(uc(m[1]), m[2]) };
    if ((m = r.match(/^treino(?:-(algaa|iei|cic|fp|ac))?(?:-(falhados|exame))?$/))) return { v: 'treino', u: uc(m[1]), modo: m[2] };
    return { v: PAGINAS.includes(r) ? r : 'hoje', falhou: r !== 'hoje' && !PAGINAS.includes(r) };
  }
  const NOMES = { dashboard: 'Dashboard', hoje: 'Hoje', plano: 'Plano', provas: 'Provas', notas: 'Notas e faltas', horario: 'Horário', definicoes: 'Definições', mais: 'Mais', disciplinas: 'Disciplinas', treino: 'Treino' };
  const titulo = (r) => (r.t ? `${r.t.t}, ${r.u.sigla}` : r.v === 'uc' ? r.u.sigla : NOMES[r.v]);
  function menus(r) {
    const cur = (c) => (c ? 'aria-current="page"' : ''), li = (h, n, c, i = h) => `<a href="#${h}" ${cur(c)}>${ic(i)}<span>${n}</span></a>`;
    const naUC = r.v === 'uc' || r.v === 'topico';
    const fechado = saved.menu === 'fechado';
    $('#app').classList.toggle('sem-lado', fechado);
    const bMenu = `<button type="button" data-acao="menu" aria-expanded="${!fechado}" aria-label="${fechado ? 'Mostrar o menu' : 'Esconder o menu'}" title="${fechado ? 'Mostrar o menu' : 'Esconder o menu'}">${ic('menu')}</button>`;
    $('#topo [href="#dashboard"]').toggleAttribute('aria-current', r.v === 'dashboard');
    $('#lado').innerHTML = fechado ? bMenu : `<div class="topo-lado"><a class="marca" href="#hoje">Estudo<small>para janeiro</small></a>${bMenu}</div>${li('dashboard', 'Dashboard', r.v === 'dashboard')}${li('hoje', 'Hoje', r.v === 'hoje')}${li('plano', 'Plano', r.v === 'plano')}${li('treino', 'Treino', r.v === 'treino')}<h2>Disciplinas</h2>${provas().map(({ u, d }) => `<a class="du u-${u.id}" href="#uc-${u.id}" ${cur(naUC && r.u === u)}><i></i><span>${u.sigla}</span><small>${mini(d)}</small></a>`).join('')}<h2>Avaliação</h2>${li('provas', 'Provas', r.v === 'provas')}${li('notas', 'Notas e faltas', r.v === 'notas')}<div class="fundo"><button type="button" data-acao="claude" class="cla">${ic('claude')}<span>Perguntar ao ${IA}</span></button><button type="button" data-acao="pesquisar">${ic('pesquisar')}<span>Pesquisar</span></button>${li('definicoes', 'Definições', r.v === 'definicoes')}${visita() ? `<button type="button" data-acao="entrar">${ic('entrar')}<span>Entrar com PIN</span></button>` : ''}</div>`;
    $('#baixo').innerHTML = [['hoje', 'Hoje', r.v === 'hoje'], ['plano', 'Plano', r.v === 'plano'], ['disciplinas', 'Disciplinas', naUC || r.v === 'disciplinas'], ['treino', 'Treino', r.v === 'treino'], ['mais', 'Mais', ['mais', 'dashboard', 'provas', 'notas', 'horario', 'definicoes'].includes(r.v)]].map((x) => li(...x)).join('');
  }
  let daRota = [];
  /* Um seletor que volta a encontrar o elemento com foco depois de a vista ser redesenhada. */
  function seletor(e) {
    if (!e || e === document.body || !e.closest('#vista, #lado, #baixo')) return '';
    if (e.id) return '#' + CSS.escape(e.id);
    const a = [...e.attributes].filter((x) => /^(data-|href$)/.test(x.name)).map((x) => `[${x.name}="${CSS.escape(x.value)}"]`).join(''), art = e.closest('[data-ex]');
    return a ? (art ? `[data-ex="${CSS.escape(art.dataset.ex)}"] ` : '') + e.tagName.toLowerCase() + a : '#vista';
  }
  function desenhar(novaPagina) {
    const r = rota(), foco = seletor(document.activeElement), y = scrollY, abertos = $$('#vista details').map((d) => d.open);
    const emCurso = novaPagina ? [] : $$('#vista [data-ex]').filter((a) => !$('.sol', a).hidden || $('input', a)?.value), placar = novaPagina ? '' : $('#placar')?.textContent;
    const h = { dashboard: vDashboard, hoje: vHoje, plano: () => vPlano(r.dia), uc: () => vUC(r.u, r.aba), topico: () => vTopico(r.u, r.t), treino: () => vTreino(r.u?.id, r.modo), provas: vProvas, notas: vNotas, horario: vHorario, definicoes: vDefinicoes, mais: vMais, disciplinas: vDisciplinas }[r.v]();
    menus(r);
    $('#vista').innerHTML = h; mat($('#vista'));
    emCurso.forEach((a) => $(`#vista [data-ex="${a.dataset.ex}"]`)?.replaceWith(a)); if (placar) $('#placar')?.replaceChildren(placar);
    document.title = `${titulo(r)} · Estudo`;
    if (novaPagina) {
      const alvo = r.dia && document.getElementById('dia-' + r.dia);
      if (alvo) alvo.scrollIntoView(); else scrollTo(0, 0);
      if (novaPagina === 'rota') $('#vista').focus({ preventScroll: true });
      const a = $('.abas [aria-current]'); a?.scrollIntoView({ block: 'nearest', inline: 'center' });
    } else { $$('#vista details').forEach((d, i) => { if (abertos[i]) d.open = true; }); scrollTo(0, y); if (foco && !document.activeElement?.matches('input, textarea')) ($(foco) || $('#vista')).focus({ preventScroll: true }); }
    daRota.forEach((f) => f(r));
  }
  function aspeto() {
    const h = document.documentElement;
    if (saved.tema === 'light' || saved.tema === 'dark') h.dataset.theme = saved.tema; else if (aspeto.mudou) { if (aspeto.casa) h.dataset.theme = aspeto.casa; else delete h.dataset.theme; }
    aspeto.mudou = true; h.dataset.letra = saved.letra || 'normal';
  }
  aspeto.casa = document.documentElement.dataset.theme;

  /* ---------- avisos e diálogos ---------- */
  let relogio;
  function avisar(m, anular) {
    const a = $('#aviso'); a.innerHTML = `<span>${E(m)}</span>${anular ? '<button type="button">Anular</button>' : ''}`; a.classList.add('ver');
    if (anular) $('button', a).onclick = () => { anular(); a.classList.remove('ver'); };
    clearTimeout(relogio); relogio = setTimeout(() => a.classList.remove('ver'), anular ? 9000 : 4000);
  }
  function dialogo(t, corpo, ok, fazer) {
    const d = $('#dlg');
    d.innerHTML = `<form method="dialog"><header class="cab"><h2 id="dlgT">${t}</h2><button type="button" class="nu" data-fecha aria-label="Fechar">${ic('fechar')}</button></header>${corpo}${ok ? `<p class="erro" role="alert" hidden></p><div class="botoes"><button class="bt cheio">${ok}</button><button type="button" class="bt" data-fecha>Cancelar</button></div>` : ''}</form>`;
    $$('[data-fecha]', d).forEach((b) => { b.onclick = () => d.close(); });
    $('form', d).onsubmit = (ev) => { ev.preventDefault(); const er = fazer?.(d); if (er) { const p = $('.erro', d); p.textContent = er; p.hidden = false; } else d.close(); };
    d.showModal(); return d;
  }
  $('#dlg').addEventListener('click', (ev) => { if (ev.target === ev.currentTarget) ev.currentTarget.close(); });
  const opUC = (s) => UCS.map((u) => `<option value="${u.id}" ${u.id === s ? 'selected' : ''}>${u.nome}</option>`).join('');
  function mudar(f, m) { const { r, anular } = comAnular(f); desenhar(); avisar(typeof m === 'function' ? m(r) : m, anular); return r; }

  function novaTarefa() {
    const r = rota();
    dialogo('Acrescentar tarefa', `<label>O que vais fazer<input type="text" id="tTxt" maxlength="140" required></label><label>Disciplina<select id="tUc">${opUC(r.u?.id || agora()?.uc)}</select></label><div class="dois"><label>Dia<input type="date" id="tD" value="${hoje()}" required></label><label>Minutos<input type="number" id="tMin" value="45" min="5" max="480" step="5" required></label></div>`, 'Acrescentar', (d) => {
      const e = acrescentar({ d: $('#tD', d).value, uc: $('#tUc', d).value, min: $('#tMin', d).value, txt: $('#tTxt', d).value });
      if (typeof e === 'string') return e;
      desenhar(); avisar('Tarefa acrescentada.', () => { por('x:' + e.id, null); desenhar(); });
    });
  }
  function acrescentar({ d, uc: u, min, txt, top }, f = por) {
    if (!eData(d)) return 'Escolhe um dia válido.';
    if (!uc(u)) return 'Escolhe a disciplina.';
    if (top && top !== 'treino' && !topico(uc(u), top)) return 'Esse tópico não existe.';
    if (!top && !String(txt || '').trim()) return 'Escreve o que vais fazer.';
    const id = 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    f('x:' + id, { d, uc: u, min: Math.min(480, Math.max(5, Math.round(Number(min)) || 45)), txt: String(txt || '').trim().slice(0, 200), top: top || null });
    return { id };
  }
  function mudarTarefa(id) {
    const t = tarefas().find((x) => x.id === id); if (!t) return;
    const d = dialogo('Mudar tarefa', `<p>${sigla(uc(t.uc))} ${E(nomeTarefa(t))}, ${horas(t.min)}</p><label>Passar para o dia<input type="date" id="mD" value="${t.d}" required></label>`, 'Mudar o dia', (x) => {
      const n = $('#mD', x).value; if (!eData(n)) return 'Escolhe um dia válido.';
      const p = provaDe(uc(t.uc)); mudar((f) => f('m:' + id, n), n >= p.d ? `Mudada para ${curta(n)}. Atenção: já é depois da prova de ${p.u.sigla}.` : `Mudada para ${curta(n)}.`);
    });
    const b = document.createElement('button'); b.type = 'button'; b.className = 'bt'; b.textContent = 'Tirar do plano';
    b.onclick = () => { d.close(); mudar((f) => f('m:' + id, 'x'), 'Tirada do plano.'); }; $('.botoes', d).append(b);
  }
  function editarProva(id) {
    const k = Object.keys(PROVA).find((x) => PROVA[x].includes(id)), u = uc(k), rec = PROVA[k][1] === id, p = rec ? recursos().find((x) => x.u === u) : provaDe(u), antes = val('c:' + id);
    const d = dialogo(`${rec ? 'Recurso' : 'Prova'} de ${u.sigla}`, `<div class="dois"><label>Dia<input type="date" id="pD" value="${p.d}" required></label><label>Hora<input type="time" id="pH" value="${p.h}" required></label></div>${rec ? '' : `<label>Sala<input type="text" id="pS" value="${E(p.local)}"></label>`}<label>A tua nota<textarea id="pN" rows="2">${E(p.nota)}</textarea></label>`, 'Guardar', (x) => {
      const o = rec ? { d: u.rec.d, h: u.rec.h } : u.exame, c = {};
      if ($('#pD', x).value !== o.d) c.date = $('#pD', x).value; if ($('#pH', x).value !== o.h) c.time = $('#pH', x).value;
      if (!rec && $('#pS', x).value.trim() && $('#pS', x).value !== o.local) c.location = $('#pS', x).value.trim(); if ($('#pN', x).value.trim()) c.note = $('#pN', x).value.trim();
      mudar((f) => f('c:' + id, c), 'Guardado.');
    });
    if (antes && Object.keys(antes).length) { const b = document.createElement('button'); b.type = 'button'; b.className = 'bt'; b.textContent = 'Repor original'; b.onclick = () => { d.close(); mudar((f) => f('c:' + id, null), 'Reposto.'); }; $('.botoes', d).append(b); }
  }

  function entrar() {
    const d = dialogo('Entrar', '');
    $('form', d).outerHTML = `<header class="cab"><h2 id="dlgT">Entrar</h2><button type="button" class="nu" data-fecha aria-label="Fechar">${ic('fechar')}</button></header>${cartaoPin('', 'Só para quem fez o site. Se estás de visita, não precisas de PIN: escreves os teus dados nas páginas.')}`;
    $('[data-fecha]', d).onclick = () => d.close(); $('#pin', d).focus();
  }
  const novoId = () => 'v' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  const NOVO = {
    aula: () => dialogo('Acrescentar aula', `<label>Disciplina<select id="vUc">${opUC()}</select></label><label>Dia<select id="vDia">${SEMANA.map((n, i) => `<option value="${i}">${n}</option>`).join('')}</select></label><div class="dois"><label>Começa às<input type="time" id="vDe" value="09:00" required></label><label>Acaba às<input type="time" id="vAte" value="11:00" required></label></div><div class="dois"><label>Turma<input type="text" id="vT" maxlength="40"></label><label>Sala<input type="text" id="vS" maxlength="40"></label></div>`, 'Acrescentar', (d) => {
      const v = { dia: +$('#vDia', d).value, de: $('#vDe', d).value, ate: $('#vAte', d).value, uc: $('#vUc', d).value, turma: $('#vT', d).value.trim(), sala: $('#vS', d).value.trim() };
      if (v.ate <= v.de) return 'A aula tem de acabar depois de começar.';
      mudar((f) => f('a:' + novoId(), v), 'Aula acrescentada.');
    }),
    entrega: () => dialogo('Acrescentar entrega', `<label>O que tens de entregar<input type="text" id="vTxt" maxlength="140" required></label><label>Disciplina<select id="vUc">${opUC()}</select></label><label>Dia<input type="date" id="vD" value="${hoje()}" required></label><label>Ligação, se houver<input type="url" id="vL" maxlength="500" placeholder="https://"></label>`, 'Acrescentar', (d) => {
      const v = { uc: $('#vUc', d).value, txt: $('#vTxt', d).value.trim(), d: $('#vD', d).value, link: $('#vL', d).value.trim() };
      if (!v.txt) return 'Escreve o que tens de entregar.'; if (!eData(v.d) || dias(hoje(), v.d) < -13 || dias(hoje(), v.d) > 399) return 'Escolhe um dia próximo.'; if (v.link && !/^https:\/\//.test(v.link)) return 'A ligação tem de começar por https://';
      mudar((f) => f('p:' + novoId(), v), 'Entrega acrescentada.');
    })
  };
  function mudarTurma(id) {
    const a = dadosVisita().absences.find((x) => x.id === id); if (!a) return;
    dialogo(`${a.compType} de ${UCS.find((u) => NO_COFRE[u.id] === a.course).sigla}`, `<label>Turma<input type="text" id="vT" maxlength="40" value="${E(a.turma)}" placeholder="Por exemplo, TP3"></label><label>Limite de faltas<input type="number" id="vL" min="0" max="200" step="1" value="${a.maxAllowed ?? ''}"></label><p><small>Deixa o limite vazio se não reprovas por faltas.</small></p>`, 'Guardar', (d) => {
      const l = $('#vL', d).value.trim(); mudar((f) => f('w:' + id, { turma: $('#vT', d).value.trim(), lim: l === '' ? null : Math.round(+l) }), 'Guardado.');
    });
  }
  function apagarVisita() {
    dialogo('Apagar os teus dados', '<p>Apaga deste aparelho as notas, as faltas, o horário, o progresso, a conversa e a chave que puseste aqui. Não dá para voltar atrás.</p>', 'Apagar tudo', () => {
      try { Object.keys(localStorage).filter((k) => k.startsWith('ua_hub_visitante_')).forEach((k) => localStorage.removeItem(k)); } catch { /* nada guardado */ }
      saved.estudo = {}; gravar(); mudouCofre(); desenhar(); avisar('Os teus dados foram apagados deste aparelho.');
    });
  }

  /* ---------- pesquisa ---------- */
  const plano = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const indice = () => [...Object.entries(NOMES).filter(([k]) => k !== 'mais').map(([k, n]) => [n, 'Página', '#' + k]),
    ...UCS.flatMap((u) => [[u.nome, u.sigla, '#uc-' + u.id], [`Exercícios de ${u.sigla}`, u.nome, `#uc-${u.id}-exercicios`], [`Ficheiros de ${u.sigla}: slides, fichas e testes`, u.nome, `#uc-${u.id}-ficheiros`], ...u.topicos.map((t) => [t.t, `Matéria de ${u.sigla}`, `#t-${u.id}-${t.id}`, [...(t.a || []).flat(), t.r].join(' ').replace(/<[^>]+>/g, ' ')]), ...FICHEIROS[u.id].flatMap(([g, l]) => l.map(([n, h]) => [n.replace(/\.pdf$/, ''), `${u.sigla}, ${g}`, h]))])];
  function pesquisar() {
    const d = dialogo('Pesquisar', '<label class="soleitor" for="busca">O que procuras</label><input type="text" enterkeyhint="search" id="busca" placeholder="Matéria, ficheiro ou página" autocomplete="off"><ul class="achados"></ul>');
    const tudo = indice(), i = $('#busca', d), ver = () => {
      const q = plano(i.value).split(/\s+/).filter(Boolean);
      const l = q.length ? tudo.map((x) => { const a = plano(x[0]), b = plano(x.slice(0, 2).join(' ')), c = b + ' ' + plano(x[3] || ''); return [q.every((w) => a.includes(w)) ? 0 : q.every((w) => b.includes(w)) ? 1 : q.every((w) => c.includes(w)) ? 2 : 9, x]; }).filter((x) => x[0] < 9).sort((a, b) => a[0] - b[0]).slice(0, 12).map((x) => x[1]) : tudo.slice(0, 4);
      $('.achados', d).innerHTML = l.map(([n, s, h]) => `<li>${/^#/.test(h) ? `<a href="${h}">` : `<a href="${E(h)}" target="_blank" rel="noopener">`}<span class="nome">${n}</span><small>${s}</small></a></li>`).join('') || '<li class="vazio">Não encontrei nada. Tenta outra palavra.</li>';
    };
    i.oninput = ver; ver(); i.focus();
    $('form', d).onsubmit = (ev) => { ev.preventDefault(); $('.achados a', d)?.click(); };
    $('.achados', d).onclick = (ev) => { if (ev.target.closest('a')) d.close(); };
  }

  /* ---------- progresso entre aparelhos ---------- */
  function exportar() {
    const c = btoa(unescape(encodeURIComponent(JSON.stringify(saved))));
    const mostra = () => { const d = dialogo('O teu progresso', '<p>Copia este código e cola-o no outro aparelho.</p><textarea id="cod" rows="5" readonly></textarea>'); $('#cod', d).value = c; $('#cod', d).select(); };
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(c).then(() => avisar('Copiado. Cola-o no outro aparelho.'), mostra); else mostra();
  }
  function importar() {
    dialogo('Colar progresso', '<p>Junta o que fizeste no outro aparelho ao que tens aqui. Onde os dois forem diferentes, fica o mais recente.</p><label>Código<textarea id="cod" rows="5" required></textarea></label>', 'Juntar', (d) => {
      let o; try { o = JSON.parse(decodeURIComponent(escape(atob($('#cod', d).value.trim())))); } catch { o = null; }
      if (!o || typeof o !== 'object' || Array.isArray(o)) return 'Este código está incompleto. Copia-o outra vez no outro aparelho.';
      const antes = JSON.stringify(saved.estudo), mudou = juntarTudo(o); ouvintes.forEach((f) => f()); desenhar();
      avisar(mudou ? 'Progresso juntado.' : 'Já tinhas tudo isto aqui.', mudou ? () => { saved.estudo = JSON.parse(antes); gravar(); ouvintes.forEach((f) => f()); desenhar(); } : null);
    });
  }
  function ics() {
    const z = (d, h) => d.replace(/-/g, '') + 'T' + h.replace(':', '') + '00', fim = (h) => `${String(Math.min(23, +h.slice(0, 2) + 2)).padStart(2, '0')}${h.slice(2)}`, lim = (s) => s.replace(/([,;\\])/g, '\\$1');
    const ev = [...provas().map((p) => [p.id, p.d, p.h, `${p.u.sigla}: ${p.nome}`, p.local]), ...recursos().map((r) => [r.id, r.d, r.h, `${r.u.sigla}: recurso`, ''])];
    const t = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Estudo//PT', ...ev.flatMap(([i, d, h, n, l]) => ['BEGIN:VEVENT', `UID:${i}@estudo`, 'DTSTAMP:20261228T120000Z', `DTSTART:${z(d, h)}`, `DTEND:${z(d, fim(h))}`, `SUMMARY:${lim(n)}`, `LOCATION:${lim(l)}`, 'END:VEVENT']), 'END:VCALENDAR'].join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([t], { type: 'text/calendar' })); a.download = 'provas-janeiro.ics'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }

  /* ---------- cliques ---------- */
  const claude = (...a) => window.HubClaude?.abrir(...a);
  const ACOES = { claude: () => claude(), pesquisar, nova: novaTarefa, exportar, importar, ics, outras: () => { const r = rota(); delete sorteios[`${r.u?.id}|${r.modo}`]; desenhar('topo'); }, maisEx: () => { filtro.n += 8; desenhar(); }, entrar, apagarVisita, ola: () => { por('o:ola', 1); desenhar(); }, trocarPlano: () => { const v = val('o:plano') === 1 ? null : 1; mudar((f) => f('o:plano', v), v ? 'Plano vazio. As tuas tarefas ficaram.' : 'Voltaste ao plano sugerido.'); }, trancar: () => { esquecerPin(); cofre = chaveCofre = null; mudarPerfil('visita'); mudouCofre(); desenhar(); }, menu: () => { saved.menu = saved.menu === 'fechado' ? 'aberto' : 'fechado'; gravar(); menus(rota()); $('#lado [data-acao=menu]').focus(); }, redistribuir: () => mudar(redistribuir, fraseAtrasos) };
  document.addEventListener('click', (ev) => {
    const b = ev.target.closest('button'); if (!b) return;
    const s = b.dataset, art = b.closest('[data-ex]');
    if (s.acao) return ACOES[s.acao]();
    if (art && s.op !== undefined) {
      const x = acha(art.dataset.ex), ok = +s.op === +x.e.a;
      $$('[data-op]', art).forEach((o, i) => { o.disabled = true; if (i === +x.e.a) o.classList.add('boa'); }); if (!ok) b.classList.add('ma');
      art.dataset.resposta = `opção ${'abcd'[+s.op]})`; registar(art, ok); return solucao(art, ok);
    }
    if (art && 'ver' in s) { solucao(art); b.remove(); return; }
    if (art && s.auto !== undefined) { registar(art, +s.auto); b.parentElement.innerHTML = +s.auto ? '<p class="certo">Registado como certo.</p>' : '<p class="rever">Volta a aparecer no treino.</p>'; return; }
    if (art && 'copiar' in s) { const t = acha(art.dataset.ex).e.t; navigator.clipboard?.writeText(t).then(() => { b.textContent = 'Copiado'; }, () => { b.textContent = 'Seleciona e copia à mão'; }); return; }
    if (art && 'pista' in s) { const visto = !$('.sol', art).hidden; return claude({ ex: art.dataset.ex, resposta: art.dataset.resposta || $('input', art)?.value || '' }, visto ? 'Não percebi bem a solução deste exercício. Explica-me passo a passo.' : 'Dá-me só uma pista para este exercício, sem a solução.'); }
    if (s.parte) { const d = b.closest('details').nextElementSibling; d.open = true; $('summary', d).focus({ preventScroll: true }); return d.scrollIntoView({ block: 'start' }); }
    if ('explica' in s) return claude(null, 'Explica-me esta matéria passo a passo, com um exemplo simples.');
    if ('maisex' in s) return claude(null, 'Cria mais 4 exercícios para este tópico, com dificuldade a subir, e junta-os à página.');
    if ('estudado' in s) { const r = rota(), v = estudado(r.u, r.t) ? 0 : 1; mudar((f) => marcarTopico(r.u, r.t, v, f), v ? 'Estudado. Também ficou riscado no plano.' : 'Desmarcado.'); return; }
    if ('plano' in s) { planoUC = s.plano; return desenhar(); }
    if (s.mudar) return mudarTarefa(s.mudar);
    if (s.editar) return editarProva(s.editar);
    if (s.novo) return NOVO[s.novo]();
    if (s.turma) return mudarTurma(s.turma);
    if (s.tirar) { mudar((f) => f(s.tirar, null), 'Tirada do horário.'); return; }
    if (s.entregue) { mudar((f) => f('d:' + s.entregue, 1), 'Marcado como entregue.'); return; }
    if (s.est) { filtro.est = s.est; filtro.n = 8; return desenhar(); }
    if (s.liga) return HubClaude.ligar(s.liga);
    if (s.desliga) return guardarChave(s.desliga, null).then(() => { mudouCofre(); desenhar(); avisar('Desligado neste aparelho.'); });
    if (s.def) { saved[s.def] = s.v; gravar(); aspeto(); return desenhar(); }
    if (s.limpar) { const l = pessoal().grades[NO_COFRE[s.limpar]].items.filter((i) => simulada(i.id)); if (visita()) { mudar((f) => l.forEach((i) => f('g:' + i.id, null)), 'Notas apagadas.'); return; } l.forEach((i) => por('g:' + i.id, null)); return desenhar(); }
    if (s.falta) { const a = pessoal().absences.find((x) => x.id === s.falta); const n = Math.max(0, faltas(a) + +s.n); por('f:' + a.id, n === a.absences ? null : n); return desenhar(); }
  });
  document.addEventListener('change', (ev) => {
    const e = ev.target;
    if (e.dataset.tarefa) { const t = tarefas().find((x) => x.id === e.dataset.tarefa); marcarTarefa(t, e.checked ? 1 : 0); desenhar(); } else if (e.id === 'fTop' || e.id === 'fNiv') { filtro[e.id === 'fTop' ? 'top' : 'niv'] = e.value; filtro.n = 8; desenhar(); } else if (e.dataset.nota) {
      const x = e.value.trim() === '' ? null : Number(e.value.replace(',', '.')), i = Object.values(pessoal().grades).flatMap((g) => g.items).find((y) => y.id === e.dataset.nota);
      if (x !== null && (Number.isNaN(x) || x < 0 || x > 20)) { avisar('Escreve uma nota entre 0 e 20.'); return desenhar(); }
      por('g:' + i.id, x === null || x === i.value ? null : x); setTimeout(desenhar);
    }
  });
  document.addEventListener('submit', async (ev) => {
    const f = ev.target;
    if ('num' in f.dataset) {
      ev.preventDefault();
      const art = f.closest('[data-ex]'), i = $('input', f), x = acha(art.dataset.ex), n = lerNum(i.value), er = $('.erro', art);
      er.hidden = !Number.isNaN(n); if (Number.isNaN(n)) { er.textContent = 'Escreve só o número, por exemplo 2,5 ou 5/2.'; i.focus(); return; }
      const certo = (v) => Math.abs(v - x.e.a) <= (x.e.tol ?? 0.0015), ok = certo(n) || (/^-?\d{1,3}([.\s]\d{3})+$/.test(i.value.trim()) && certo(Number(i.value.replace(/[.\s]/g, '')))); art.dataset.resposta = i.value; registar(art, ok); solucao(art, ok);
    } else if ('pin' in f.dataset) {
      ev.preventDefault();
      const b = $('button', f), er = $('.erro', f); b.disabled = true; b.textContent = 'A abrir…'; er.hidden = true;
      try { await abrirComPin($('#pin', f).value.trim(), $('#pinL', f).checked); if (f.closest('#dlg')) $('#dlg').close(); desenhar(); } catch { b.disabled = false; b.textContent = 'Abrir'; er.textContent = 'PIN errado. Vê se está em minúsculas e sem espaços.'; er.hidden = false; $('#pin', f).select(); }
    }
  });
  $('.saltar').onclick = (ev) => { ev.preventDefault(); $('#vista').focus(); };
  document.addEventListener('keydown', (ev) => { if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'k') { ev.preventDefault(); if (!$('#dlg').open) pesquisar(); } });
  addEventListener('hashchange', () => { filtro.n = 8; filtro.top = ''; if (rota().v !== 'treino') sorteios = {}; desenhar('rota'); });
  addEventListener('load', () => mat($('#vista')));

  $('#topo [data-acao=pesquisar]').innerHTML = ic('pesquisar'); $('#topo [href="#dashboard"]').innerHTML = ic('dashboard'); $('#topo .cla').textContent = IA; $('#chat').setAttribute('aria-label', IA);
  setInterval(() => { const c = $('#contagem'); if (c && !document.hidden) c.textContent = contagem(c.dataset.d, c.dataset.h); }, 1000);
  /* ---------- progresso na página privada (claude.ai): passa sozinho entre aparelhos ---------- */
  async function ligarBase() {
    const db = await window.claude?.use?.('db').catch(() => null); if (!db) return;
    const doc = db.doc('progresso/estado'); let pronto = false, aGravar = false, sujo = false, rel;
    const enviar = async () => {
      if (!pronto || aGravar || !sujo) return; aGravar = true; sujo = false;
      try { await doc.set({ json: JSON.stringify(saved.estudo) }); sincronia = 'O teu progresso passa sozinho entre os aparelhos em que abres esta página.'; } catch { sujo = true; sincronia = 'Não consegui guardar o progresso na conta. Está guardado neste aparelho e volto a tentar.'; }
      aGravar = false; if (sujo) rel = setTimeout(enviar, 8000);
    };
    ouvintes.push(() => { sujo = true; clearTimeout(rel); rel = setTimeout(enviar, 1200); });
    doc.onSnapshot((s) => {
      let r = {}; try { r = s.exists ? JSON.parse(s.data().json) : {}; } catch { r = {}; }
      const mudou = juntar(r);
      if (!s.metadata?.fromCache) { pronto = true; if (Object.keys(saved.estudo).some((k) => !r[k] || saved.estudo[k].t > r[k].t)) { sujo = true; enviar(); } sincronia ||= 'O teu progresso passa sozinho entre os aparelhos em que abres esta página.'; }
      if (mudou && ['dashboard', 'hoje', 'plano', 'uc', 'disciplinas'].includes(rota().v) && rota().aba !== 'exercicios' && !$('#dlg').open && !document.activeElement?.matches('#vista input:not([type=checkbox]), #vista textarea')) desenhar();
    }, () => {});
  }

  carregar(true);
  if (!visita()) try { juntar(JSON.parse(ler('hub-estudo-v1') || '{}')); } catch { /* progresso da primeira versão da página privada */ }
  let diaAberto = hoje();
  document.addEventListener('visibilitychange', () => { if (!document.hidden && diaAberto !== hoje()) { diaAberto = hoje(); desenhar(); } });
  aspeto(); desenhar('topo'); tentarAbrir(); ligarBase();
  if (!NO_CLAUDE && 'serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('./sw.js').catch(() => {});

  return { $, $$, E, parte, UCS, FICHEIROS, NO_CLAUDE, IA, modelo: () => saved.ia, visita, cartaoPin, aoMudarCofre: (f) => doCofre.push(f), lerChave, guardarChave, ic, uc, topico, rota, titulo, desenhar, texto, mat, avisar, acha, exercicios, conta, todosEx, est, nivel, NIVEIS, provas, provaDe, recursos, tarefas, feita, nomeTarefa, agora, atrasadas, estudado, nEstudados, marcarTarefa, marcarTopico, redistribuir, acrescentar, comAnular, por, val, hoje, eData, curta, longa, horas, soma, frasePreciso, aspeto, gravar, get saved() { return saved; }, get cofre() { return cofre; }, fraseAtrasos, notas: (u) => ({ v: notas(u), itens: cofre.grades[NO_COFRE[u.id]].items, r: CONTAS[NO_COFRE[u.id]](notas(u)) }), faltasDe: (u) => cofre.absences.filter((a) => a.course === NO_COFRE[u.id]).map((a) => ({ turma: a.turma, faltas: faltas(a), limite: a.mandatory ? a.maxAllowed : null })), aoMudarPagina: (f) => daRota.push(f) };
})();
