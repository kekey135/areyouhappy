import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { questions, surveyQuestions } from '../public/questions.js';

const phases = ['survey', 'discussion', 'priority'];
const votable = ['survey', 'happy', 'factors', 'ideas', 'priority'];
const json = (data, status = 200) => Response.json(data, {status, headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const fail = (message, status = 400) => Object.assign(new Error(message), { status });
export const initial = () => ({ epoch:randomUUID(), phase:'survey', status:'open', title:'', themes:[], highlight:'', answers:{} });

function activeState(state) {
  const opening = state.phase === 'ready' || surveyQuestions.includes(state.phase);
  return opening ? { ...state, phase:'survey', status:'open' } : state;
}

function configuredKey() {
  const key = process.env.MODERATOR_KEY;
  if (!key || key.length < 16) throw fail('Kunci moderator belum diatur.', 503);
  return key;
}
function authorized(req) {
  const expected = Buffer.from(configuredKey());
  const authorization = req.headers.get('Authorization') ?? '';
  const supplied = Buffer.from(authorization.startsWith('Bearer ') ? authorization.slice(7) : '');
  return expected.length === supplied.length && timingSafeEqual(expected, supplied);
}

function cloudStorage() {
  const endpoint = process.env.SUPABASE_URL?.replace(/\/$/, '');
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!endpoint || !secret) throw fail('Penyimpanan belum terhubung.', 503);
  const url = endpoint + '/rest/v1/pusbikes_poll';
  const headers = {apikey:secret, Authorization:'Bearer ' + secret, 'Content-Type':'application/json'};
  async function remote(path, options = {}) {
    const response = await fetch(url + path, {...options, headers:{...headers,...options.headers}, signal:AbortSignal.timeout(7000)});
    if (!response.ok) throw fail('Penyimpanan sedang tidak tersedia.', 503);
    const result = await response.text();
    return result ? JSON.parse(result) : null;
  }
  return {
    async read() {
      const path = '?id=eq.main&select=revision,state';
      const records = await remote(path);
      if (records.length) return records[0];
      await remote('?on_conflict=id', {method:'POST', headers:{Prefer:'resolution=ignore-duplicates,return=minimal'}, body:JSON.stringify({id:'main',state:initial()})});
      return (await remote(path))[0];
    },
    async write(revision, state) {
      const records = await remote('?id=eq.main&revision=eq.' + revision, {method:'PATCH', headers:{Prefer:'return=representation'},body:JSON.stringify({revision:revision + 1,state})});
      return records.length === 1;
    }
  };
}

function currentOptions(state) {
  return questions[state.phase]?.options ?? (state.phase === 'priority' ? state.themes : []);
}
function clean(value, limit) {
  if (typeof value !== 'string') throw fail('Isian tidak valid.');
  return value.trim().replace(/\s+/g, ' ').slice(0, limit);
}
function distribution(options, answers) {
  return options.map((_, i) => answers.filter(answer => answer === i).length);
}
function view(state, admin) {
  const {epoch,phase,status,highlight} = state;
  const answers = Object.values(state.answers[phase] ?? {});
  const options = currentOptions(state);
  const counts = status === 'revealed' && options.length ? distribution(options, answers) : null;
  const data = {epoch,phase,status,highlight:phase === 'discussion' ? highlight : '',options,count:answers.length,counts};
  if (phase === 'survey' && status === 'revealed') {
    data.summary = Object.fromEntries(surveyQuestions.map(name => {
      const values = Object.values(state.answers[name] ?? {});
      const choices = questions[name].options;
      return [name, {total:values.length, counts:choices ? distribution(choices, values) : null}];
    }));
    data.highlight = highlight;
  }
  if (admin) {
    data.themes = state.themes;
    data.ideas = Object.values(state.answers.ideas ?? {});
    data.highlight = highlight;
  }
  return data;
}
function moderate(state, body) {
  const {action} = body;
  if (action === 'phase') {
    if (!phases.includes(body.phase)) throw fail('Sesi tidak tersedia.');
    if (body.phase === 'priority' && state.themes.length < 2) throw fail('Siapkan minimal dua pilihan prioritas.');
    if (state.phase !== body.phase) return {...state,phase:body.phase,status:'closed'};
  } else if (action === 'open' && votable.includes(state.phase)) {
    return {...state,status:'open'};
  } else if (action === 'close' && state.status === 'open') {
    return {...state,status:'closed'};
  } else if (action === 'reveal' && ['survey','happy','factors','priority'].includes(state.phase) && state.status === 'closed') {
    return {...state,status:'revealed'};
  } else if (action === 'highlight') {
    return {...state,highlight:clean(body.text, 420)};
  } else if (action === 'themes') {
    if (Object.keys(state.answers.priority ?? {}).length || (state.phase === 'priority' && state.status === 'open')) {
      throw fail('Pilihan sudah dikunci untuk voting ini.');
    }
    if (!Array.isArray(body.themes) || body.themes.length > 5) throw fail('Isi maksimal lima pilihan.');
    const themes = [...new Set(body.themes.map(t => clean(t, 90)).filter(Boolean))];
    if (themes.length < 2) throw fail('Isi minimal dua pilihan berbeda.');
    return {...state,themes};
  } else if (action === 'reset') {
    if (body.confirm !== 'RESET') throw fail('Konfirmasi reset diperlukan.');
    return initial();
  }
  throw fail('Tindakan tidak tersedia untuk kondisi sesi ini.', 409);
}

function vote(state, body) {
  if (state.status !== 'open' || state.epoch !== body.epoch || state.phase !== body.phase) throw fail('Pertanyaan ini sudah ditutup atau berganti.', 409);
  if (typeof body.id !== 'string' || !/^[a-f0-9]{32}$/.test(body.id)) throw fail('Identitas browser tidak valid.');
  const id = createHash('sha256').update(state.epoch + ':' + body.id).digest('hex');
  const answers = state.answers[state.phase] ?? {};
  if (Object.hasOwn(answers,id)) return state;
  if (state.phase === 'survey') {
    const response = body.value;
    if (!response || typeof response !== 'object' || Array.isArray(response)) throw fail('Isi ketiga pertanyaan terlebih dahulu.');
    const entries = surveyQuestions.map(name => {
      const choices = questions[name].options;
      const value = choices ? response[name] : clean(response[name] ?? '', 280);
      if (choices ? !Number.isInteger(value) || value < 0 || value >= choices.length : !value) {
        throw fail('Isi ketiga pertanyaan terlebih dahulu.');
      }
      return [name, {...state.answers[name], [id]:value}];
    });
    return {...state, answers:{...state.answers, ...Object.fromEntries(entries), survey:{...answers, [id]:true}}};
  }
  const options = currentOptions(state);
  const value = state.phase === 'ideas' ? clean(body.value, 280) : body.value;
  if (state.phase === 'ideas' ? !value : !Number.isInteger(value) || value < 0 || value >= options.length) throw fail('Isi jawaban terlebih dahulu.');
  return {...state,answers:{...state.answers,[state.phase]:{...answers,[id]:value}}};
}

export async function handle(request, storage) {
  try {
    const method = request.method;
    if (method !== 'GET' && method !== 'POST') return json({error:'Metode tidak tersedia.'},405);
    const admin = new URL(request.url).searchParams.get('mode') === 'moderator';
    if (admin && !authorized(request)) return json({error:'Kunci moderator salah.'},401);
    const db = storage ?? cloudStorage();
    if (method === 'GET') return json(view(activeState((await db.read()).state),admin));
    const raw = await request.text();
    if (raw.length > 4096) throw fail('Isian terlalu panjang.',413);
    let body;
    try { body = JSON.parse(raw); } catch { throw fail('Isian tidak valid.'); }
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw fail('Isian tidak valid.');
    for (let attempt = 0; attempt < 18; attempt++) {
      const {revision,state:stored} = await db.read();
      const state = activeState(stored);
      const next = admin ? moderate(state,body) : vote(state,body);
      if (next === state || await db.write(revision,next)) return json(view(next,admin));
      await new Promise(resolve => setTimeout(resolve, attempt * 12 + Math.random() * 18));
    }
    throw fail('Banyak respons masuk. Silakan coba lagi.',503);
  } catch (error) {
    if (!error.status) console.error('Live poll service error:',error.name);
    return json({error:error.status ? error.message : 'Layanan sedang tidak tersedia.'},error.status ?? 503);
  }
}
