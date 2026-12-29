"""Звірка «сайт і Android»: дії сайту, яких застосунок не викликає.

Запуск з кореня репозиторію:  python3 scripts/app-parity.py
Шляхи, зібрані в коді з частин (наприклад, '$path/mark'), скрипт може не впізнати, тому список — привід
перевірити очима, а не вирок. Що свідомо лишається на сайті — docs/web-vs-app-checklist.md.
"""
import glob
import json
import re
import subprocess

R = json.loads(subprocess.run(['php', 'artisan', 'route:list', '--json'], capture_output=True, text=True, check=True).stdout)
norm=lambda u: re.sub(r'\{[^}]+\}','*',u.strip('/'))
web={};site=set();v1=set()
for r in R:
    ms=[m for m in r['method'].split('|') if m!='HEAD']
    u=r['uri']
    mw=' '.join(r['middleware']) if isinstance(r['middleware'],list) else str(r['middleware'])
    for m in ms:
        if u.startswith('api/v1/site/'): site.add((m,norm(u[12:])))
        elif u.startswith('api/v1/'): v1.add((m,norm(u[7:])))
        elif u.startswith('api/') or u.startswith('_') : pass
        else: web[(m,norm(u))]=(u,r['action'].split('\\')[-1])
dart='\n'.join(open(f).read() for f in glob.glob('mobile/lib/**/*.dart',recursive=True))
dart=re.sub(r'\$\{(?:[^{}]|\{[^{}]*\})*\}|\$[a-zA-Z_]\w*','*',dart)
strs=set(re.findall(r"['\"]((?:/api/v1)?/[^'\"\s]*)",dart))
strs|=set(re.findall(r"['\"]([a-z][a-z0-9-]*(?:/[^'\"\s]*)?)['\"]",dart))
def nd(s):
    s=re.sub(r'\$\{[^}]*\}|\$\w+','*',s); s=s.split('?')[0].strip('/')
    return re.sub(r'^api/v1/(site/)?','',s)
used={nd(s) for s in strs}
def calls(u):
    if u in used: return True
    parts=u.split('/')
    for x in used:
        p=x.split('/')
        n=min(len(p),len(parts))
        if len(p)>len(parts): continue
        t=parts[-n:]
        if not all(a==b or a=='*' or b=='*' for a,b in zip(p,t)): continue
        lit=sum(a==b!='*' for a,b in zip(p,t)); need=len([q for q in t if q!='*'])
        if len(p)==len(parts) and lit>=max(1,need-1) and p[0]==parts[0] and (p[-1]==t[-1] or t[-1]=='*' or p[-1]=='*' and lit>=need-1): return True
        if len(p)<len(parts) and lit==need and lit>=1 and parts[0] in 'c f clans servers games livecast shows cinema tournaments events voice music listen settings leader'.split() and (p[0]!='*' ): return True
    return False
out={'Міст є, у застосунку не знайдено':[],'Моста немає':[]}
skip=re.compile(r'^(admin|dev|developers|oauth|login|register|logout|two-factor|passkeys|email|password|forgot|reset|webhooks?|sitemap|robots|embed|widget|storage|up$|health|broadcasting|\.well|livewire|install|legal|rules|sanctum|user/|cinema|pc/|plus/billing|billing|dashboard|shop/buy|push/web|mail/|account/switcher)')
for (m,u),(raw,act) in sorted(web.items(),key=lambda x:x[0][1]):
    if skip.match(u) or m=='OPTIONS': continue
    b=(m,u) in site; v=(m,u) in v1
    if b or v:
        if not calls(u): out['Міст є, у застосунку не знайдено'].append((m,raw,act))
    elif m!='GET': 
        if not calls(u): out['Моста немає'].append((m,raw,act))
for k,l in out.items():
    print('##',k,len(l))
    for x in l: print(*x)
