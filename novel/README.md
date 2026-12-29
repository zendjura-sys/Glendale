# Новела «Не той призов, не та Система»

Ren'Py 8.6.2, комедійне фентезі. Готова перша дія: пролог і розділи 1–5 (дракон, підземелля, Ейнарк, руїни, столиця). Задум — `../docs/novel.md`.

- **Сюжет** — `story/01-prologue.txt`, `story/03-chapter1.txt` … `07-chapter5.txt`, **навички, завдання, речі, слова бою** — `story/02-skills.txt`, меню — `story/00-menu.txt`.
  Рядок «українська¦російська¦англійська». Далі `python3 tools/story.py <SDK>`: скрипт робить `game/story_*.rpy` і
  `game/tl`, а на забутий переклад лається. Руками їх не правимо.
- **Система** — `game/system.rpy`: навички, бій, погоня, усі вікна. Нова навичка: рядок у `SKILLS`, значок у
  `tools/system_art.cjs`, дія через `owns("ключ")`, пробудження через `call awaken("ключ")`.
- **Емоції** — перед реплікою: `elia sad "…"`, у думках так само: `mind laugh "…"` (портрет біля тексту). Елія має: worried, angry,
  confused, cry, gloomy, indifferent, joy, laugh, love, proud, rage, sad, scared, shock, shy, sorrow, sorry, thoughtful. Ней: smile, angry, confused, gloomy,
  indifferent, joy, laugh, love, rage, sad, scared, sorrow, thoughtful. Соара: proud, angry, confused, gloomy,
  indifferent, joy, laugh, love, rage, sad, scared, shock, smug, sorrow, thoughtful. Ліза: proud, angry, confused, gloomy,
  indifferent, joy, laugh, love, rage, sad, scared, shock, shy, sorrow, thoughtful. Каеде: worried, angry, confused, gloomy,
  grateful, indifferent, joy, laugh, rage, sad, scared, shock, smile, sorrow, thoughtful, tired. Тору: calm, angry, confused, gloomy,
  indifferent, joy, laugh, love, rage, sad, scared, shock, smile, sorrow, thoughtful. Торговець: worried, angry, confused, cry, gloomy,
  indifferent, joy, laugh, love, rage, sad, scared, smug, sorrow, thoughtful. Архіваріус: stern, angry, confused, gloomy,
  indifferent, joy, laugh, love, rage, sad, scared, shock, sorrow, thoughtful, tired. Доля (`fate`): proud, angry, confused, gloomy,
  indifferent, joy, laugh, love, rage, sad, scared, shock, smile, sorrow, thoughtful. Мірель (`mirel`): smile, angry, confused, gloomy,
  indifferent, joy, laugh, love, rage, sad, scared, shock, shy, sorrow, thoughtful. Сільві (`sylvie`): stern, angry, confused, gloomy,
  indifferent, joy, laugh, love, rage, sad, scared, shy, smile, sorrow, thoughtful. Сейн (`sein`): smile, angry, confused, gloomy,
  indifferent, joy, laugh, love, rage, sad, scared, shock, smug, sorrow, thoughtful. Рея (`rhea`): ті самі, що в Сільві. Стражник (`guard`): bored,
  angry, confused, gloomy, indifferent, joy, laugh, love, rage, sad, scared, shock, sorrow, thoughtful. Цілителька (`healer`):
  stern, angry, confused, gloomy, indifferent, joy, laugh, love, rage, sad, scared, smile, sorrow, thoughtful. Головний герой (`me joy "…"`) на сцені не стоїть, його видно в портреті
  біля репліки: smile, angry, confused, gloomy, indifferent, joy, laugh, love, proud, rage, sad, scared, shock, shy, sorrow, thoughtful
  (місце голови — `HERO_AT` у `game/look.rpy`). Демон (`demon`): ті самі, що в Сейна.
  Чудовиська (`dog`, `dragon`, `mimic`, `slime`; гоблін має ще й усі людські емоції, крім shock і shy):
  angry, indifferent, rage, scared.
- **Фамільяри** — `show dragonling joy`; без емоції — calm.
  Дракончик (`dragonling`): affection, angry, cry, joy, laugh, offended, sad, scared, tired.
  Лисеня (`foxfire`): affection, angry, joy, offended, sad, scared, tired.
  Сова (`owl`): affection, angry, joy, offended, sad, scared, shock, tired.
  Дух-Буркотун (`spirit`): affection, joy, laugh, offended, sad, scared, shock, smug. У бою сам міняє обличчя.
- **Приручення дракона** — `label tame_dragon`, шанс рахує `taming()`: 10%, з навичками `dragon`, `language`, `charm` і після першої невдачі — до 40%.
  Вдалося — є навичка `oath`: на неї й дивиться сюжет (`owns("oath")`). Фламіра доросла; має 18 поз, зайві проти інших — `flirt` і `invite`.
- **Бій** — `call battle_hounds` очима героя, `call battle_hounds(["toru calm", "nei smile"])` — із соратниками ліворуч.
  Місця й розмір рахує `ranks()` у `game/system.rpy`: що більше фігур, то вони дрібніші; повнофігурні чудовиська стоять на землі з тінню.
  Дракон — `call battle("Duel", ["toru angry"], "mountain_rewind")`: третє слово — мітка, куди веде поразка. Слова бою — `DUEL`.
- **Довіра** — `$ bond("toru")` (toru, kaede, flamira, mia, marianna, urara, elia; 0–100), щабель — `rank`, особиста сцена — `if near("mia", 46):`, видно в підсумку розділу. Магніт множить її лише для дорослих супутниць.
- **Річ без значка** — рядок у `STAND_IN` (`game/system.rpy`) показує схожий; з’явиться `images/item/<річ>.png` — візьме його.
- Нового героя
  додає `tools/faces.py`: тіло одне, у грі лежать лише обличчя; місце обличчя — рядки у `FACES_AT` і `CALM` (`game/look.rpy`). Жест чи поворот голови той самий
  скрипт кладе цілим малюнком у `images/pose/<герой>/`, у сценарії різниці немає.
- **Перехід між розділами** — `game/chapters.rpy`, у сценарії один рядок:
  `call chapter(_("Розділ 2¦Глава 2¦Chapter 2"), _("Назва¦Название¦Title"), "bg dungeon", "portal")`. Візерунки: `clock` — боги й час,
  `flame` — вогонь і біда, `portal` — магія, `page` — спокійна сторінка книги. П’ятий параметр — дрібний підпис.
- **Заставка** «GCDEV Studio» — `game/splash.rpy`. Телефон, поки вантажиться, показує її перший кадр `android-presplash.png`
  (1280×720, знімок `show screen studio(still=True)`; піксель угорі ліворуч чорний — ним телефон фарбує поля збоку).
- **Оформлення** малює код: `NODE_PATH=$(npm root -g) node tools/system_art.cjs game` — рамки, кнопки, магічне коло.
- **Значки** навичок, речей, бою й застосунку намальовані; нові вирізає `tools/cutout.py … icon`.
- **Герої, чудовиська, місця** — ШІ за запитами `art/` (їх робить `tools/art_prompts.py`). Тло вирізає `tools/cutout.py`.
  Запис про кожен малюнок — `../docs/licenses.md`.
- **Моди** — `game/modkit.py` читає й перевіряє ZIP (чистий Python, без рушія), `game/mods.rpy` показує екран «Моди» і грає
  сценарій. Мод не виконує код: лише свої команди, малюнки й звук, усе береться просто з архіву. Приклад —
  `mods/lantern.zip`, його збирає `tools/mod_sample.py`. Інструкція для авторів — на сайті: «Розробникам → Моди»; нова команда
  означає рядок і там. Перевірка: `python3 tools/test_modkit.py` і тест `routes.mods`.
- **Звук** — `game/audio`. Музика й голоси чудовиськ — записи CC0 (джерела — `../docs/licenses.md`), решту синтезує `tools/sound.py`.
  Музика: menu, shore (чертог, храм), road, stone (місто), evening, friends (тепла сцена), guild, chase (хитрощі), battle, dragon, villain — усі `…_theme`; danger — тривога.
  Фон: wind, forest, crowd, surf. Гучність зведена: музика −18 LUFS, фон −30. Нове беремо лише CC0 і одразу дописуємо в ліцензії.
- **Шрифти** збирає `tools/fonts.py`.
- **Запуск:** `<SDK>/renpy.sh novel`. **Перевірка:** `lint` і `test` тією ж командою; `test` проходить пролог і розділи 1–5 трьома збірками навичок і трьома мовами; один розділ окремо — `test "routes.later(number=3,lang=None,way=0)"`.
- **Android:** збирає GitHub (`.github/workflows/novel.yml`), файл — у «Artifacts». Ключ підпису там тимчасовий, тому
  перед новою пробною версією стару треба видалити з телефона. Для Google Play потрібен постійний ключ у секретах GitHub.
- **Архів** — `archive/bereh`: перша історія «Берег без імені» з усіма малюнками. У збірку не потрапляє.
