import { isIPv4 } from 'node:net';
import { timingSafeEqual } from 'node:crypto';
import { parseStudioAction } from './studio-hotkeys';

/**
 * Пульт студії з телефона: ПК відкриває маленький сервер у локальній мережі, телефон сканує QR
 * і керує сценами, мікрофоном, записом і бачить чат. Тут — чисті частини (без Electron і мережі).
 */
export type RemoteState = {
    scenes: { name: string; active: boolean }[];
    mic: { muted: boolean; enabled: boolean };
    desktop: { muted: boolean; enabled: boolean };
    recording: boolean;
    live: boolean;
    rtmp: boolean;
    studioMode: boolean;
    replay: boolean;
};
export type RemoteChat = { platform: string; author: string; text: string; at: number };

export const REMOTE_PORT = 47800;

/** Токен з адреси (?t=…) збігається з виданим — порівняння сталого часу. */
export function tokenOk(url: string | undefined, token: string): boolean {
    const got = new URL(url ?? '/', 'http://x').searchParams.get('t') ?? '';
    const a = Buffer.from(got);
    const b = Buffer.from(token);
    return a.length === b.length && b.length > 0 && timingSafeEqual(a, b);
}

/** Дія з тіла запиту: лише ті, що й у гарячих клавіш студії. */
export function remoteAction(body: string): string | null {
    const action = body.trim().slice(0, 32);
    return parseStudioAction(action) ? action : null;
}

/** Тільки приватні IPv4-адреси, які приймає studioRemoteUri у Flutter. */
export function lanAddresses(nets: Record<string, { family: string | number; address: string; internal: boolean }[] | undefined>): string[] {
    const out: string[] = [];
    for (const list of Object.values(nets)) {
        for (const n of list ?? []) {
            const v4 = n.family === 'IPv4' || n.family === 4;
            if (!v4 || n.internal || !isIPv4(n.address)) continue;
            const [a, b] = n.address.split('.').map(Number);
            if (a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31)) out.push(n.address);
        }
    }
    // Спершу домашні мережі 192.168.*, далі 10.* і 172.16–31.*.
    const rank = (a: string): number => (a.startsWith('192.168.') ? 0 : a.startsWith('10.') ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(a) ? 2 : 3);
    return out.sort((a, b) => rank(a) - rank(b));
}

/** Сторінка пульта для телефона: без зовнішніх файлів, оновлення раз на секунду. */
export function remotePage(token: string): string {
    const t = JSON.stringify(token);
    return `<!doctype html><html lang="uk"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#131313"><title>Пульт стріму GameCon</title><style>
:root{color-scheme:dark;--bg:#131313;--card:#22252c;--line:#2e333d;--a:#6b8afd;--t:#f2f3f5;--m:#9aa0ab;--red:#f43f5e}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--t);font:15px/1.4 system-ui,-apple-system,"Segoe UI",sans-serif;padding:16px 16px calc(16px + env(safe-area-inset-bottom))}
h1{font-size:17px;margin:0 0 4px}.sub{color:var(--m);font-size:13px;margin:0 0 14px}h2{font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:var(--m);margin:18px 0 8px}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}button{font:inherit;color:var(--t);background:var(--card);border:1px solid var(--line);border-radius:14px;padding:14px 10px;min-height:52px;text-align:left;cursor:pointer}
button:active{transform:scale(.98)}button.on{border-color:var(--a);background:color-mix(in srgb,var(--a) 22%,var(--card))}button.rec.on,button.off{border-color:var(--red);background:color-mix(in srgb,var(--red) 22%,var(--card))}
.badges{display:flex;gap:6px;flex-wrap:wrap}.b{font-size:12px;padding:3px 9px;border-radius:99px;background:var(--card);color:var(--m)}.b.live{background:var(--red);color:#fff}
#chat{display:flex;flex-direction:column;gap:6px;max-height:40vh;overflow:auto}.msg{background:var(--card);border-radius:12px;padding:8px 10px;font-size:14px}.msg b{color:var(--a);font-weight:600;margin-right:6px}
.err{color:var(--red);font-size:13px;min-height:18px;margin-top:10px}
</style></head><body><h1>Пульт стріму GameCon</h1><p class="sub" id="st">Підключаємось…</p><div class="badges" id="badges"></div>
<h2>Сцени</h2><div class="grid" id="scenes"></div><h2>Звук і запис</h2><div class="grid" id="ctl"></div><h2>Чат</h2><div id="chat"><span class="sub">Повідомлень ще немає.</span></div><p class="err" id="err"></p>
<script>
const T=${t};const q=s=>document.querySelector(s);const esc=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
async function act(a){try{const r=await fetch('/action?t='+encodeURIComponent(T),{method:'POST',body:a});if(!r.ok)throw 0;q('#err').textContent='';setTimeout(load,150)}catch{q('#err').textContent='Не вдалося — студія закрита чи пульт вимкнено.'}}
function btn(label,a,cls){return '<button class="'+cls+'" data-a="'+esc(a)+'">'+esc(label)+'</button>'}
async function load(){try{const r=await fetch('/state?t='+encodeURIComponent(T));if(!r.ok)throw 0;const{state:s,chat}=await r.json();q('#st').textContent=s?'Підключено до студії':'Студія ще не надіслала стан…';if(!s)return;
q('#badges').innerHTML=(s.live?'<span class="b live">LiveCast</span>':'')+(s.rtmp?'<span class="b live">Рестрім</span>':'')+(s.recording?'<span class="b live">Запис</span>':'')+(s.replay?'<span class="b">Буфер повтору</span>':'');
q('#scenes').innerHTML=s.scenes.slice(0,9).map((x,i)=>btn(x.name,'scene:'+(i+1),x.active?'on':'')).join('')+(s.studioMode?btn('Перехід ▶','transition','on'):'');
q('#ctl').innerHTML=(s.mic.enabled?btn(s.mic.muted?'Мікрофон вимкнено':'Мікрофон','mic',s.mic.muted?'off':'on'):'')+(s.desktop.enabled?btn(s.desktop.muted?'Звук системи вимкнено':'Звук системи','desktop',s.desktop.muted?'off':'on'):'')+btn(s.recording?'Зупинити запис':'Почати запис','record','rec'+(s.recording?' on':''))+(s.replay?btn('Зберегти повтор','replay',''):'');
if(chat.length)q('#chat').innerHTML=chat.slice(-30).reverse().map(m=>'<div class="msg"><b>'+esc(m.author)+'</b>'+esc(m.text)+'</div>').join('')}catch{q('#st').textContent='Немає зв’язку з ПК. Телефон і ПК мають бути в одній мережі.'}}
document.addEventListener('click',e=>{const b=e.target.closest('button[data-a]');if(b)act(b.dataset.a)});load();setInterval(load,1000);
</script></body></html>`;
}
