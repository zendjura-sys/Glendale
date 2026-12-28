"""Повертає вхід на edge-вузол Oracle (Ubuntu), коли SSH-ключ загублено.

Запускати в Oracle Cloud Shell: спершу створити RSA-ключ ~/.ssh/gcedge і консольне підключення з ним
(oci compute instance-console-connection create). Скрипт м'яко перезавантажує сервер, зупиняє GRUB клавішею Esc,
дописує новий ключ до authorized_keys користувача ubuntu й запускає сервер знову. Старі ключі лишаються.
Повідомлення латиницею, бо консоль на телефоні ламає кирилицю. Опис: docs/edge.md.
"""
import base64, hashlib, os, pty, re, select, subprocess, sys, time
KEY = open(os.path.expanduser(os.environ.get('GC_KEY', '~/.ssh/gcedge.pub'))).read().strip()
LOG = open(os.path.expanduser('~/gc3.log'), 'ab', 0)
def say(t): print(time.strftime('%H:%M:%S ') + t, flush=True)
def oci(a): return subprocess.run('oci ' + a + ' --raw-output', shell=True, stdout=subprocess.PIPE, universal_newlines=True).stdout.strip()
CONN, RESET = os.environ.get('GC_CONN'), os.environ.get('GC_RESET')
if not CONN:
    C = os.environ['OCI_TENANCY']
    I = oci("compute instance list -c %s --display-name GCDEV --lifecycle-state RUNNING --query 'data[0].id'" % C)
    if not I.startswith('ocid1.instance'): sys.exit('STOP: server ne najden')
    CONN = oci("compute instance-console-connection list -c %s --instance-id %s --query \"data[?\\\"lifecycle-state\\\"=='ACTIVE'] | [0].\\\"connection-string\\\"\"" % (C, I))
    if not CONN.startswith('ssh '): sys.exit('STOP: konsol ne najdena')
    O = 'ssh -i ~/.ssh/gcedge -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new '
    CONN = re.sub(r'\bssh (?=-)', lambda m: O, CONN)
    RESET = 'oci compute instance action --instance-id %s --action SOFTRESET >/dev/null' % I
pid, fd = pty.fork()
if pid == 0: os.execvp('bash', ['bash', '-c', CONN])
buf = b''
def read(t):
    global buf
    end = time.time() + t
    while True:
        left = end - time.time()
        if left <= 0 or not select.select([fd], [], [], left)[0]: return True
        try: d = os.read(fd, 65536)
        except OSError: d = b''
        if not d: return False
        LOG.write(d); buf += d
def clean(): return re.sub(rb'\x1b\[[0-9;?=]*[A-Za-z]', b'', buf).replace(b'\r', b'')
def wait(pats, t, key=None, gap=0.15):
    end, nxt = time.time() + t, 0
    global buf
    while time.time() < end:
        c = clean()
        for p in pats:
            if re.search(p, c): return p
        if key and time.time() >= nxt: os.write(fd, key); nxt = time.time() + gap
        if select.select([fd], [], [], gap if key else 0.5)[0] and not read(0.01): sys.exit('STOP: konsol zakrylas')
        if len(buf) > 60000: buf = buf[-20000:]
    return None
def typ(s, end=b'\r'):
    for ch in s.encode(): os.write(fd, bytes([ch])); read(0.01)
    os.write(fd, end)
def cmd(s, pat, t=20):
    global buf
    read(0.3); buf = b''; typ(s); return wait([pat], t)
ENDING = 'Server zapustitsya kak obychno. Prishlite snimok.'
if not read(8): sys.exit('STOP: konsol ne otkrylas:\n' + clean().decode('utf8', 'replace')[-600:])
os.write(fd, b'\r'); read(2)
if not clean().strip(): sys.exit('STOP: konsol molchit. Perezagruzki ne bylo, prishlite snimok.')
say('Konsol otkryta')
LINUX = rb'Linux version|Booting Linux|EFI stub'
got = None
for n, first in ((1, b'loading'), (2, b'starting'), (3, b'loading'), (4, b'starting')):
    say('Perezagruzka, popytka %d' % n)
    buf = b''
    if subprocess.call(RESET, shell=True): sys.exit('STOP: perezagruzka ne prinyata')
    if not wait([rb'(?i:' + first + rb') Boot[0-9A-F]{4}'], 420):
        say('Ne uvidel nachala zapuska'); break
    buf = b''
    got = wait([rb'grub>', rb'GNU GRUB', LINUX, rb'Boot Manager'], 60, b'\x1b', 0.03)
    if got in (rb'grub>', rb'GNU GRUB'): break
    menu = got == rb'Boot Manager'
    got = None
    say('Ne uspel ostanovit zapusk')
    if not menu: wait([rb'login:'], 300); read(90)
if not got: sys.exit('NE POLUCHILOS. ' + ENDING)
read(3)
if not clean().rstrip().endswith(b'grub>'):
    buf = b''; os.write(fd, b'c')
    if not wait([rb'grub>'], 10): sys.exit('STOP: net stroki grub. Najmite Reboot v Oracle.')
say('Zagruzchik ostanovlen')
ok = False
for v, i in (('/vmlinuz-7.0.0-1015-oracle', '/initrd.img-7.0.0-1015-oracle'), ('/vmlinuz', '/initrd.img'), ('/boot/vmlinuz', '/boot/initrd.img')):
    cmd('search --no-floppy --file --set=root ' + v, rb'grub>\s*$')
    cmd('linux %s root=LABEL=cloudimg-rootfs ro console=tty1 console=ttyAMA0 init=/bin/bash' % v, rb'grub>\s*$', 60)
    if b'error' in clean(): continue
    cmd('initrd ' + i, rb'grub>\s*$', 120)
    if b'error' not in clean(): ok = True; break
if not ok: typ('reboot'); sys.exit('STOP: yadro ne najdeno. ' + ENDING)
buf = b''; typ('boot')
say('Zapuskayu sluzhebnyj rezhim')
SH = rb'root@[^\n]*[#]\s*$'
if not wait([SH], 300): sys.exit('STOP: net sluzhebnoj stroki. Najmite Reboot v Oracle.')
read(3)
def sh(s, t=30): return cmd(s + '; echo "rc"=$?', rb'\nrc=0', t)
A = '/home/ubuntu/.ssh/authorized_keys'
good = sh('mount -o remount,rw /') and sh('id ubuntu') and sh('install -d -m 700 -o ubuntu -g ubuntu /home/ubuntu/.ssh') and sh(': > /root/.k')
b = base64.b64encode((KEY + '\n').encode()).decode()
for p in range(0, len(b), 60):
    good = good and sh("printf %s '" + b[p:p + 60] + "' >> /root/.k")
H = hashlib.sha256((KEY + '\n').encode()).hexdigest()
good = good and sh('base64 -d /root/.k > /root/.k2') and sh("echo '%s  /root/.k2' | sha256sum -c" % H)
if good:
    good = sh('touch %s && cp -a %s %s.old' % (A, A, A)) and sh('echo >> ' + A) and sh('cat /root/.k2 >> ' + A) and sh('chown ubuntu:ubuntu %s && chmod 600 %s' % (A, A))
say('Klyuch zapisan' if good else 'KLYUCH NE ZAPISAN')
sh('rm -f /root/.k /root/.k2'); sh('sync', 60); sh('mount -o remount,ro /', 60)
buf = b''; typ('echo b > /proc/sysrq-trigger')
if not wait([LINUX], 180): sys.exit('Server ne perezapustilsya. Najmite Reboot v Oracle.')
say('Server zapuskaetsya kak obychno')
wait([rb'login:'], 300)
say('GOTOVO' if good else 'NE POLUCHILOS. Prishlite snimok.')
