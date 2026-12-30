# Failoria переїхала до окремого репозиторію

Ця гілка `zendjura-sys/Glendale:game` залишена для довідки. Усі нові зміни гри, перевірки та збірки виконуй у [zendjura-sys/Failoria, гілка game](https://github.com/zendjura-sys/Failoria/tree/game). Гілка `main` там містить сайт на Laravel.

Для роботи з грою створи окрему копію, оскільки новий репозиторій використовує Git SHA-256, а старий — SHA-1. Хеші комітів після перенесення змінилися.

```sh
git clone --branch game --single-branch https://github.com/zendjura-sys/Failoria.git Failoria-game
```

Перед початком роботи прочитай `AGENTS.md`, `docs/plan.md` та `docs/novel.md` у новій копії. Код новели міститься в `novel/`, інструкція з розгортання порталу — у `portal/README.md`.
