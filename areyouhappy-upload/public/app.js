import { questions, surveyQuestions } from './questions.js';
import { qrSvg } from './qr.js';

const main = document.getElementById('main');
const connection = document.getElementById('connection');
const toast = document.getElementById('toast');
const modes = {peserta:'Peserta',layar:'Layar utama',moderator:'Moderator'};
const getLink = mode => './?view=' + mode;
const requestedMode = new URL(location.href).searchParams.get('view');
const mode = requestedMode ?? 'peserta';
document.body.dataset.view = mode;
const format = new Intl.NumberFormat('id-ID',{maximumFractionDigits:1});
const escape = value => String(value ?? '').replace(/[&<>"']/g,ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const statusLabels = {open:'Poll dibuka',closed:'Poll ditutup',revealed:'Hasil ditampilkan'};
let publicBase = location.origin + location.pathname;
let key = sessionStorage.getItem('pusbikes-moderator') || '';
let current, viewSignature, timer, busy = false, refreshing = false, mutation = 0;

function message(text) {
  toast.hidden = false;
  toast.textContent = text;
  clearTimeout(timer);
  timer = setTimeout(() => { toast.hidden = true; },4200);
}
function participantId() {
  let id = localStorage.getItem('pusbikes-participant');
  if (!id) {
    id = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2,'0')).join('');
    localStorage.setItem('pusbikes-participant',id);
  }
  return id;
}
const receipt = state => 'pusbikes-voted-' + state.epoch + '-' + state.phase;

async function api(body, access = key) {
  const response = await fetch('./api/live' + (mode === 'moderator' ? '?mode=moderator' : ''), {
    method:body ? 'POST' : 'GET',cache:'no-store',
    headers:{...(body ? {'Content-Type':'application/json'} : {}),...(mode === 'moderator' ? {Authorization:'Bearer ' + access} : {})},
    ...(body ? {body:JSON.stringify(body)} : {})
  });
  const result = await response.json();
  if (!response.ok) throw Object.assign(new Error(result.error),{status:response.status});
  return result;
}
function home() {
  return '<section class="hero"><p class="kicker">Polling dan sharing session</p><h1>Pusbikes<br>Now &amp; Future</h1><p>Suara kita hari ini, prioritas Pusbikes ke depan.</p><a class="button primary" href="' + getLink('peserta') + '">Ikut sesi</a></section><div class="home-links grid">' +
    Object.entries(modes).map(([id,label]) => '<a href="' + getLink(id) + '" class="card"><h2>' + label + '</h2><p>' + {peserta:'Jawab polling dan kirim usulan.',layar:'Tampilkan QR, pertanyaan, dan hasil.',moderator:'Kelola sesi dan voting.'}[id] + '</p></a>').join('') + '</div>';
}
function login() {
  return '<section class="card login"><p class="kicker">Moderator</p><h1>Masuk ke panel</h1><form id="login"><label for="access">Kunci moderator</label><input id="access" name="key" type="password" required autocomplete="current-password"><button class="primary">Masuk</button><p class="form-error" role="alert"></p></form></section>';
}
function radioChoices(options, name) {
  return options.map((option, i) => '<label class="choice"><input type="radio" name="' + name + '" value="' + i + '" required><span>' + escape(option) + '</span></label>').join('');
}
function surveyFields() {
  const fields = surveyQuestions.map((name, index) => {
    const { title, prompt, options } = questions[name];
    const field = options ? radioChoices(options, name) :
      '<label class="sr-only" for="ideas-text">Usulan Anda</label><textarea id="ideas-text" name="ideas" required maxlength="280" placeholder="Tulis satu perubahan yang Anda usulkan."></textarea>';
    return '<fieldset class="survey-question" data-survey-step' + (index ? ' hidden' : '') +
      '><legend tabindex="-1">' + (name === 'happy' ? prompt : title) +
      '</legend>' + (name === 'happy' ? '' : '<p class="muted">' + prompt + '</p>') + '<div class="survey-options">' + field + '</div></fieldset>';
  }).join('');
  return '<p class="tag" data-survey-progress aria-live="polite">Pertanyaan 1 dari ' + surveyQuestions.length + '</p>' +
    fields + '<div class="row between"><button type="button" data-survey-back hidden>Kembali</button>' +
    '<button type="button" class="primary" data-survey-next>Lanjut</button>' +
    '<button type="submit" class="primary" hidden>Kirim jawaban</button></div>';
}
function moveSurvey(form, direction) {
  const steps = [...form.querySelectorAll('[data-survey-step]')];
  const index = steps.findIndex(step => !step.hidden);
  const target = steps[index + direction];
  if (!target) return;
  if (direction > 0 && [...steps[index].elements].some(field => !field.reportValidity())) return;
  steps[index].hidden = true;
  target.hidden = false;
  form.querySelector('[data-survey-progress]').textContent = 'Pertanyaan ' + (index + direction + 1) + ' dari ' + steps.length;
  form.querySelector('[data-survey-back]').hidden = target === steps[0];
  const last = target === steps.at(-1);
  form.querySelector('[data-survey-next]').hidden = last;
  form.querySelector('[type="submit"]').hidden = !last;
  target.querySelector('legend').focus();
}
function participant(state) {
  const question = questions[state.phase];
  let content = '<p class="kicker">Peserta</p><h1>Pusbikes Now &amp; Future</h1><p class="muted">Tunggu moderator membuka polling. Pertanyaan akan tampil otomatis di sini.</p>';
  if (question) {
    content = '<p class="kicker">' + question.label + '</p><h1>' + question.title + '</h1><p class="muted">' + question.prompt + '</p>';
    if (state.phase === 'discussion') content += '<p class="tag">Sharing session berlangsung</p>';
    else if (localStorage.getItem(receipt(state))) content += '<p class="tag live">Jawaban terkirim</p><p>Terima kasih sudah mengisi polling.</p>';
    else if (state.status !== 'open') content += '<p class="tag">' + statusLabels[state.status] + '</p><p>Tunggu arahan moderator.</p>';
    else {
      const fields = state.phase === 'survey' ? surveyFields() : state.phase === 'ideas'
        ? '<label for="idea">Usulan Anda</label><textarea id="idea" name="idea" required maxlength="280" placeholder="Tulis satu perubahan yang Anda usulkan…"></textarea>'
        : radioChoices(state.options, 'choice');
      const wizard = state.phase === 'survey';
      content += '<form id="vote"' + (wizard ? ' novalidate' : '') + '>' + fields +
        (wizard ? '' : '<button type="submit" class="primary">Kirim jawaban</button>') + '<p class="form-error" role="alert"></p></form>';
    }
  }
  return '<section class="participant card">' + content + '</section>';
}
function chart(options, counts, total, mood = false) {
  return '<div class="chart' + (mood ? ' mood-chart' : '') + '">' + options.map((option, i) => {
    const percent = total ? counts[i] * 100 / total : 0;
    return '<div class="bar"><div class="barlabel"><span>' + escape(option) + '</span><strong>' +
      format.format(percent) + '% <small>(' + counts[i] + ')</small></strong></div><div class="track" aria-hidden="true"><div class="fill" style="width:' + percent + '%"></div></div></div>';
  }).join('') + '</div>';
}
function surveyResults(state) {
  const { happy, factors, ideas } = state.summary;
  const favorable = happy.counts.slice(3).reduce((sum, value) => sum + value, 0);
  const favorPercent = happy.total ? format.format(favorable * 100 / happy.total) + '%' : '—';
  return '<section class="results-board" aria-label="Hasil polling pembuka">' +
    '<header class="results-banner"><div><p class="kicker">Hasil polling pembuka</p><h1>Are You Happy Now?</h1></div>' +
    '<div class="results-total"><strong>' + format.format(state.count) + '</strong><span>respons lengkap</span></div></header>' +
    '<div class="results-grid">' +
    '<section class="result-card mood-card"><div class="result-heading"><div><h2>Suasana kerja</h2><p>' + format.format(happy.total) + ' jawaban</p></div><div class="result-highlight"><strong>' + favorPercent + '</strong><span>Bahagia atau sangat bahagia</span></div></div>' +
    chart(questions.happy.options, happy.counts, happy.total, true) + '</section>' +
    '<section class="result-card"><div class="result-heading"><div><h2>Faktor utama</h2><p>' + format.format(factors.total) + ' jawaban</p></div></div>' +
    chart(questions.factors.options, factors.counts, factors.total) + '</section></div>' +
    '<section class="ideas-band"><div><p class="kicker">Pusbikes ke depan</p><h2>' + format.format(ideas.total) + ' usulan masuk</h2></div>' +
    '<p>' + (state.highlight ? escape(state.highlight) : 'Ringkasan usulan akan ditampilkan saat moderator menambahkannya.') + '</p></section></section>';
}
function stage(state) {
  const question = questions[state.phase];
  const shareUrl = new URL(publicBase);
  shareUrl.searchParams.set('view','peserta');
  const link = shareUrl.href;
  const badge = state.phase === 'ready' ? 'Menunggu sesi' : state.phase === 'discussion' ? 'Sharing session' : statusLabels[state.status];
  const toolbar = '<div class="stage-top"><p class="tag ' + (state.status === 'open' ? 'live' : '') + '">' + badge + '</p><button type="button" data-full>Layar penuh</button></div>';
  if (state.summary) return toolbar + surveyResults(state);
  if (state.phase === 'survey') {
    return toolbar + '<div class="stage-grid grid stage-opening"><section class="hero stage-panel"><p class="kicker">Pusbikes Now &amp; Future</p><h1>Are You<br>Happy Now?</h1><p>' +
      (state.status === 'open' ? 'Scan QR dan jawab tiga pertanyaan dalam sekali kirim.' : 'Polling ditutup. Hasil akan segera ditampilkan.') +
      '</p><p class="stage-count"><strong id="stage-count">' + state.count + '</strong> respons lengkap</p></section>' +
      '<aside class="card join"><h2>Ikut dari HP</h2>' + qrSvg(link) + '<a href="' + escape(link) + '">' + escape(shareUrl.host) + '</a></aside></div>';
  }
  let panel = '<section class="hero stage-panel"><h1>Pusbikes<br>Now &amp; Future</h1><p>Scan QR untuk ikut polling dan sharing session.</p></section>';
  if (question) {
    let details = '<p class="prompt muted">' + question.prompt + '</p>';
    if (state.phase === 'discussion' && state.highlight) details += '<blockquote>' + escape(state.highlight) + '</blockquote>';
    if (state.counts) {
      details = '<div class="chart" aria-label="Distribusi jawaban">' + state.options.map((option,i) => {
        const count = state.counts[i];
        const percent = state.count ? count * 100 / state.count : 0;
        return '<div class="bar"><div class="barlabel"><span>' + escape(option) + '</span><strong>' + format.format(percent) + '% · ' + count + '</strong></div><div class="track" aria-hidden="true"><div class="fill" style="width:' + percent + '%"></div></div></div>';
      }).join('') + '</div>';
    }
    if (state.phase !== 'discussion') details += '<p class="stage-count"><strong id="stage-count">' + state.count + '</strong> respons</p>';
    panel = '<section class="card stage-panel' + (state.counts ? ' results' : '') + '"><p class="kicker">' + question.label + '</p><h1>' + question.title + '</h1>' + details + '</section>';
  }
  return toolbar + '<div class="grid stage-grid">' + panel + '<aside class="card join"><h2>Ikut dari HP</h2>' + qrSvg(link) + '<a href="' + escape(link) + '">' + escape(link.replace(/^https?:\/\//,'')) + '</a></aside></div>';
}
function action(label,name,enabled = true,primary = false) {
  return '<button class="' + (primary ? 'primary' : '') + '" data-action="' + name + '"' + (enabled ? '' : ' disabled') + '>' + label + '</button>';
}
function moderator(state) {
  const question = questions[state.phase];
  const canVote = question && state.phase !== 'discussion';
  const canReveal = canVote && state.phase !== 'ideas';
  const phaseButtons = ['survey','discussion','priority'].map(id => [id,questions[id].label]);
  return '<section class="control"><div class="row between"><h1>Panel moderator</h1><a class="button" href="' + getLink('layar') + '" target="_blank" rel="noopener">Buka layar utama</a></div><div class="grid control-grid"><aside class="card"><h2>Urutan sesi</h2><div class="phase-list">' +
    phaseButtons.map(([id,label]) => '<button class="' + (state.phase === id ? 'selected' : '') + '" data-phase="' + id + '"' + (state.phase === id ? ' aria-current="step"' : '') + '>' + label + '</button>').join('') +
    '</div></aside><div class="control-right"><section class="card"><div class="row between"><h2>' + (question?.title ?? 'Pusbikes Now &amp; Future') + '</h2><span class="tag' + (state.status === 'open' ? ' live' : '') + '">' +
    (canVote ? statusLabels[state.status] : question?.label ?? 'Pembuka') + '</span></div>' +
    (canVote ? '<p><strong id="moderator-count">' + state.count + '</strong> respons masuk</p><div class="row">' + action('Buka polling','open',state.status !== 'open',true) + action('Tutup polling','close',state.status === 'open') + (canReveal ? action('Tampilkan hasil','reveal',state.status === 'closed') : '') + '</div>' : '') +
    '</section><section class="card"><h2>Usulan masuk <span class="tag" id="idea-count">' + state.ideas.length + '</span></h2><ol id="ideas" class="ideas-list"></ol><p id="no-ideas" class="muted">Belum ada usulan.</p></section>' +
    '<section class="card"><h2>Bahan sharing session</h2><form id="highlight"><label for="highlight-text">Ringkasan usulan untuk layar hasil dan sharing session</label><textarea id="highlight-text" name="text" maxlength="420">' + escape(state.highlight) + '</textarea><button>Simpan ringkasan</button></form></section>' +
    '<section class="card"><h2>Pilihan voting prioritas</h2><form id="themes"><label for="theme-text">Tulis dua sampai lima pilihan, satu pilihan per baris</label><textarea id="theme-text" name="themes">' + escape(state.themes.join('\n')) + '</textarea><button>Simpan pilihan</button></form></section>' +
    '<section class="card"><div class="row between"><strong>Persiapan acara</strong><button class="danger" data-action="reset">Reset respons dan sesi</button></div></section></div></div></section>';
}

function render(state, force = false) {
  current = state;
  const signature = state && JSON.stringify([state.epoch,state.phase,state.status,state.options,state.highlight,state.counts,state.summary,mode === 'peserta' && localStorage.getItem(receipt(state))]);
  if (force || signature !== viewSignature) {
    viewSignature = signature;
    const drafts = new Map([...main.querySelectorAll('#highlight textarea,#themes textarea')].map(field => [field.id,field.value === field.defaultValue ? null : field.value]));
    main.innerHTML = state ?
      ({peserta:participant,layar:stage,moderator}[mode]?.(state) ?? home()) :
      mode === 'moderator' ? login() : home();
    for (const [id,draft] of drafts) if (draft !== null && document.getElementById(id)) document.getElementById(id).value = draft;
  }
  if (state) {
    for (const id of ['stage-count','moderator-count']) {
      const count = document.getElementById(id);
      if (count && count.textContent !== String(state.count)) count.textContent = state.count;
    }
    const ideas = document.getElementById('ideas');
    if (ideas && ideas.dataset.count !== String(state.ideas.length)) {
      ideas.replaceChildren(...state.ideas.map(idea => Object.assign(document.createElement('li'),{textContent:idea})));
      ideas.dataset.count = state.ideas.length;
      document.getElementById('no-ideas').hidden = Boolean(state.ideas.length);
      document.getElementById('idea-count').textContent = state.ideas.length;
    }
  }
  main.setAttribute('aria-busy','false');
}
async function refresh() {
  if (busy || refreshing || !Object.hasOwn(modes,mode) || (mode === 'moderator' && !key)) return;
  refreshing = true;
  const version = mutation;
  try {
    const state = await api();
    if (mutation !== version) return;
    render(state);
    connection.hidden = true;
  }
  catch (error) {
    if (mutation !== version) return;
    if (mode === 'moderator' && error.status === 401) {
      key = ''; sessionStorage.removeItem('pusbikes-moderator'); render(null,true);
    } else {
      connection.hidden = false; connection.textContent = 'Menghubungkan ulang';
      if (!current) main.querySelector('.loading')?.replaceChildren(error.message || 'Sesi belum terhubung.');
    }
  } finally { refreshing = false; }
}
main.addEventListener('submit',async event => {
  event.preventDefault();
  const form = event.target;
  const button = form.querySelector('button[type="submit"],button:not([type])');
  if (!button || button.disabled) return;
  if (form.id === 'vote' && current.phase === 'survey') {
    if (button.hidden) { moveSurvey(form, 1); return; }
    if (!form.reportValidity()) return;
  }
  if (busy) { message('Sedang menyinkronkan sesi. Coba lagi sebentar.'); return; }
  const input = new FormData(form);
  const errorBox = form.querySelector('.form-error');
  if (errorBox) errorBox.textContent = '';
  button.disabled = true;
  busy = true;
  mutation++;
  try {
    if (form.id === 'login') {
      const nextKey = input.get('key');
      const state = await api(null,nextKey);
      key = nextKey; sessionStorage.setItem('pusbikes-moderator',key);
      render(state,true);
    } else if (form.id === 'vote') {
      const{epoch,phase} = current;
      const value = phase === 'survey'
        ? { happy:Number(input.get('happy')), factors:Number(input.get('factors')), ideas:input.get('ideas') }
        : phase === 'ideas' ? input.get('idea') : Number(input.get('choice'));
      const next = await api({epoch,phase,id:participantId(),value});
      localStorage.setItem(receipt(current),'1');
      render(next);
    } else if (form.id === 'highlight' || form.id === 'themes') {
      const field = form.querySelector('textarea');
      const body = form.id === 'highlight' ? {action:'highlight',text:input.get('text')} : {action:'themes',themes:input.get('themes').split(/\r?\n/).filter(line => line.trim())};
      const next = await api(body);
      field.defaultValue = field.value;
      render(next,true);
      message('Tersimpan.');
    }
  } catch (error) { if (errorBox) errorBox.textContent = error.message; else message(error.message); }
  finally { busy = false; button.disabled = false; }
});
main.addEventListener('click',async event => {
  const button = event.target.closest('button');
  if (!button) return;
  if (button.hasAttribute('data-survey-next') || button.hasAttribute('data-survey-back')) {
    moveSurvey(button.form, button.hasAttribute('data-survey-next') ? 1 : -1);
    return;
  }
  if (button.hasAttribute('data-full')) {
    try { if (document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen(); }
    catch { message('Gunakan mode layar penuh dari browser.'); }
    return;
  }
  const {action,phase} = button.dataset;
  if (!action && !phase) return;
  if (busy) { message('Sedang menyinkronkan sesi. Coba lagi sebentar.'); return; }
  if (action === 'reset' && !window.confirm('Hapus seluruh respons dan kembalikan sesi ke pembuka?')) return;
  busy = true;
  mutation++;
  try {
    const state = await api(phase ? {action:'phase',phase} : {action,...(action === 'reset' ? {confirm:'RESET'} : {})});
    if (action === 'reset') main.querySelectorAll('textarea').forEach(field => { field.value = field.defaultValue; });
    render(state);
  } catch (error) { message(error.message); }
  finally { busy = false; }
});

if (mode !== 'peserta' || !requestedMode) document.getElementById('nav').innerHTML = Object.entries(modes).map(([id,label]) => '<a href="' + getLink(id) + '"' + (id === mode ? ' aria-current="page"' : '') + '>' + label + '</a>').join('');
if (['localhost','127.0.0.1','[::1]'].includes(location.hostname) && ['layar','moderator'].includes(mode)) {
  try {
    const response = await fetch('./api/local',{headers:{...(mode === 'moderator' ? {'x-pusbikes-local':'1'} : {})}});
    if (response.ok) {
      const local = await response.json();
      if (local.base) publicBase = local.base + location.pathname;
      if (local.key && mode === 'moderator') key = local.key;
    }
  } catch { /* Hosted service has no local bootstrap. */ }
}
if (!Object.hasOwn(modes,mode) || (mode === 'moderator' && !key)) render(null,true);
else await refresh();
if (Object.hasOwn(modes,mode)) setInterval(refresh,mode === 'peserta' ? 2200 : 1100);
