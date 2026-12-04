import http from 'node:http';
import { readFile, mkdir, rename, writeFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { handle, initial } from './lib/live.js';

const root = fileURLToPath(new URL('.',import.meta.url));
const directory = process.env.POLL_DATA_DIR || join(root,'.data');
await mkdir(directory,{recursive:true});
const file = join(directory,'session.json');
const moderatorFile = join(directory,'moderator-key.txt');
const localLogin = !process.env.MODERATOR_KEY;
if (localLogin) {
  try { process.env.MODERATOR_KEY = (await readFile(moderatorFile,'utf8')).trim(); }
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
    process.env.MODERATOR_KEY = randomBytes(28).toString('hex');
    await writeFile(moderatorFile,process.env.MODERATOR_KEY,{mode:0o600});
  }
}
let snapshot;
try { snapshot = JSON.parse(await readFile(file,'utf8')); }
catch (error) {
  if (error.code !== 'ENOENT') throw error;
  snapshot = {revision:0,state:initial()};
  await writeFile(file,JSON.stringify(snapshot),{mode:0o600});
}
let queue = Promise.resolve();
const storage = {
  read:async () => snapshot,
  write(revision,state) {
    const change = queue.then(async () => {
      if (revision !== snapshot.revision) return false;
      const next = {revision:revision + 1,state};
      await writeFile(file + '.tmp',JSON.stringify(next),{mode:0o600});
      await rename(file + '.tmp',file);
      snapshot = next;
      return true;
    });
    queue = change.catch(() => {});
    return change;
  }
};
const port = Number(process.env.PORT || 4178);
const lan = Object.values(networkInterfaces()).flat().find(i => i.family === 'IPv4' && !i.internal)?.address;
const publicBase = lan ? 'http://' + lan + ':' + port : '';
const types = { 'index.html':'text/html; charset=utf-8','app.js':'text/javascript; charset=utf-8','questions.js':'text/javascript; charset=utf-8','qr.js':'text/javascript; charset=utf-8','style.css':'text/css; charset=utf-8' };
const server = http.createServer(async (req,res) => {
  try {
    const url = new URL(req.url,'http://' + req.headers.host);
    if (url.pathname === '/api/local') {
      const loopback = ['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
      const localHost = ['localhost','127.0.0.1','[::1]'].includes(url.hostname);
      if (!loopback || !localHost || req.headers['sec-fetch-site'] === 'cross-site' || req.headers['sec-fetch-site'] === 'same-site') {
        res.writeHead(404).end();
        return;
      }
      const payload = { base:publicBase };
      if (localLogin && req.headers['x-pusbikes-local'] === '1') payload.key = process.env.MODERATOR_KEY;
      res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(payload));
      return;
    }
    if (url.pathname === '/api/live') {
      const body = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 8192) { res.writeHead(413).end(); return; }
        body.push(chunk);
      }
      const response = await handle(new Request(url,{method:req.method,headers:req.headers,body:body.length ? Buffer.concat(body) : undefined}),storage);
      res.writeHead(response.status,Object.fromEntries(response.headers)).end(await response.text());
      return;
    }
    const name = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
    if (!Object.hasOwn(types,name)) { res.writeHead(404).end(); return; }
    const content = await readFile(join(root,'public',name));
    res.writeHead(200,{'Content-Type':types[name],'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'}).end(content);
  } catch {
    if (!res.headersSent) res.writeHead(500);
    res.end();
  }
});
server.listen(port,'0.0.0.0',() => {
  console.log('Moderator: http://127.0.0.1:' + port + '/?view=moderator');
  console.log('Layar utama: http://127.0.0.1:' + port + '/?view=layar');
  if (publicBase) console.log('Peserta pada Wi-Fi yang sama: ' + publicBase + '/?view=peserta');
});
