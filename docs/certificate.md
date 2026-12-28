# Сертифікат сайту (https)

Стан на 26.12.2026. Продовжується сам, руками нічого робити не треба.

## Як влаштовано

- Сертифікат `gamecon-main` веде certbot: `gamecon.online`, `www.`, `voice.`, `mail.`. Перевірка — через nginx (порт 80 має бути відкритий).
- nginx, голос і пошта читають старий шлях `/etc/letsencrypt/live/gamecon.online/`. Там **посилання** на `/etc/letsencrypt/live/gamecon-main/`, тож шляхи в налаштуваннях не міняли.
- Після продовження спрацьовують гачки з `/etc/letsencrypt/renewal-hooks/deploy/`: `gamecon-nginx.sh` перечитує nginx, `gamecon-mail.sh` — Postfix і Dovecot (його ставить `deploy/mail/setup-inbound.sh`).
- До 26.12.2026 тут лежав сертифікат `*.gamecon.online`, покладений вручну. Certbot про нього не знав і не продовжував. Копія — `/root/gamecon-cert-old`.
- Інші піддомени (`smtp.`, `imap.` тощо) сертифікат не покриває: пошта налаштовується на `mail.gamecon.online`.

Сайт сам стежить за строком (`app/Services/System/SiteWatch.php`): нагадує за 10, 5, 3 і 1 день, останні два — ще й листом.

## Перевірити

```bash
sudo certbot certificates
sudo certbot renew --cert-name gamecon-main --dry-run
```

## Якщо домену немає у списку certbot

```bash
sudo certbot certonly --nginx --cert-name gamecon-main -d gamecon.online -d www.gamecon.online -d voice.gamecon.online -d mail.gamecon.online
sudo ln -sf /etc/letsencrypt/live/gamecon-main/fullchain.pem /etc/letsencrypt/live/gamecon.online/fullchain.pem
sudo ln -sf /etc/letsencrypt/live/gamecon-main/privkey.pem /etc/letsencrypt/live/gamecon.online/privkey.pem
sudo nginx -t && sudo systemctl reload nginx
```

Не повторюйте невдалий випуск багато разів: Let’s Encrypt обмежує спроби. Новий піддомен — та сама команда `certonly` з повним списком адрес.
