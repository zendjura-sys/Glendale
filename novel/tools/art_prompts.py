"""Робить запити для ШІ-художника: один файл — один герой, тло або набір значків. python3 tools/art_prompts.py art"""
import pathlib
import shutil
import sys

out = pathlib.Path(sys.argv[1])
STYLE = """## Style
Modern anime visual novel art for a bright comedic fantasy adventure: clean confident line art, soft cel shading, rich jewel colours, small gold details. Original design, not based on any existing character, artist, book, anime or studio."""
ONE = "Draw ONE image with ONE character. This is a sprite for a visual novel."
BACK = {"green": "bright green (#00FF00)", "pink": "bright magenta (#FF00FF)"}


def rules(back, frame):
    return f"""## Technical rules
- Portrait format 3:4, as large as you can, at least 1500 px high.
- {frame}
- Eye level camera, body facing the viewer. Light comes from the right side of the picture.
- Background: one flat {BACK[back]} colour with no gradient, shadow, floor or glow on it. The background colour must not appear on the character.
- Sharp, clean outer edge, so the figure can be cut out.
- No text, logo, watermark, frame, second character, character sheet or collage."""


HUMAN = "The figure is shown from the top of the head to the knees, centred. Leave a small margin above the head and at both sides. Weapons and props stay inside the picture."
FACES = {
    "joy": "a happy open smile", "laugh": "laughing, eyes closed", "sad": "sad, eyebrows raised in the middle", "cry": "crying, tears on the cheeks",
    "thoughtful": "thoughtful, looking aside", "love": "tender soft smile, light blush, warm eyes", "angry": "angry, frowning", "rage": "furious, shouting",
    "shy": "embarrassed, looking away, blushing cheeks, friendly and comic", "scared": "frightened, eyes wide", "smug": "smug, one eyebrow raised, looking down on everyone",
    "shock": "comically shocked, mouth open", "proud": "proud, chin up", "tired": "tired, unwell, eyes half closed", "smile": "a small, sincere smile", "sorry": "guilty, pleading, eyes shining",
}
index = []


def write(folder, key, title, text):
    path = out / folder / f"{key}.md"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(f"# {title}\n\n{text.strip()}\n", "utf-8")
    index.append((folder, key, title))


def sprite(folder, key, title, who, pose, first, faces, back="green", frame=HUMAN, wide=""):
    more = "\n".join(f"{n}. `{key}_{f}.png`: {FACES[f]}." for n, f in enumerate(faces, 2))
    after = f"""

## Next images
After the first image, stop and wait. Each time I write "next", draw the next line from this list, again as ONE separate image:

{more}

Use the first image as the reference. Keep the same face, hair, outfit, pose, framing, scale, light and background. Change only the facial expression (and very slightly the shoulders and head). Make every expression clearly different from the others.""" if faces else ""
    technical = rules(back, frame)
    if wide:
        technical = technical.replace("Portrait format 3:4, as large as you can, at least 1500 px high", f"Landscape format {wide}, as large as you can, at least 1920 px wide").replace("body facing the viewer. ", "")
    write(folder, key, title, f"{ONE}\n\n## Character\n{who}\n\n## Pose\n{pose}\nFirst image, `{key}.png`: {first}.\n\n{STYLE}\n\n{technical}{after}")


def scene(folder, key, title, what, light):
    write(folder, key, title, f"""Draw ONE picture: a background for a visual novel, file `bg_{key}.png`.

## Place
{what}

## Light and mood
{light}

{STYLE}

## Technical rules
- Landscape format 16:9, as large as you can, at least 1920 px wide.
- No people, animals or monsters. Characters will be placed on top, so keep the middle calm and open.
- The lower third will be covered by the text box: put nothing important there.
- Eye level camera. No text, letters, logo, watermark or frame.""")


def icons(key, title, colours, rows):
    lines = "\n".join(f"{n}. `{k}.png`: {what}." for n, (k, what) in enumerate(rows, 1))
    write("8-icons", key, title, f"""These are icons for a fantasy game. Draw them ONE BY ONE: one image = one icon.
Draw only icon number 1 now, then stop and wait. Each time I write "next", draw the next line from the list.

## List
{lines}

## Look
- Square 1:1 picture, at least 1024 px.
- One round magical medallion fills the picture: {colours}. Deep indigo enamel inside, the symbol in the middle.
- The symbol is large and simple, readable when the icon is only 60 px wide. Painted, slightly glowing, with a small highlight.
- All icons are one set: the same medallion, size, light from the upper right, and line thickness. Use the first icon as the reference.
- Outside the medallion: one flat bright green (#00FF00) colour. No green on the icon itself.
- No text, letters, numbers, watermark or second icon.""")


for old in out.glob("*"):
    shutil.rmtree(old) if old.is_dir() else old.unlink()

G, H, L, P, M, F = "1-gods", "2-heroes", "3-girls", "4-people", "5-monsters", "6-familiars"
sprite(G, "elia", "Богиня Элия",
       "Young adult goddess of reincarnation, looks about 20. Long silver hair, big blue eyes, a thin golden halo that sits slightly crooked. Elegant long white and sky-blue dress with gold trim, long sleeves, a short cape like folded wings. Charming, clumsy, easily flustered.",
       "Hugs a thick glowing golden book to her chest with both arms.", "tries to look important and solemn, but is clearly nervous", ["joy", "sorry", "cry", "shock", "shy", "proud", "angry", "laugh"])
sprite(G, "archivist", "Старший бог-архивариус",
       "Ancient stern god of the heavenly archive, looks about 60. Very long white beard tucked into his belt, small round glasses, heavy midnight-blue robe embroidered with golden constellations, keys and scrolls on the belt.",
       "One hand holds a huge rubber stamp, the other a very long scroll.", "strict, suspicious look over the glasses", ["angry", "shock", "tired"])
sprite(G, "fate", "Богиня сломанных часов (загадка: чья вторая Система?)",
       "Mysterious adult goddess, looks about 30. Black hair with one crimson strand, calm golden eyes, a dark red and black formal long dress with a high collar, broken clock hands floating behind her like a crown.",
       "One raised hand holds a small glowing crimson cube.", "calm, knows more than she says", ["smile", "angry", "shock"])
sprite(H, "hero", "Главный герой (игрок)",
       "Young adult man, 21, an ordinary guy from modern Earth in a fantasy world. Messy dark-brown hair, lively grey eyes. Simple travelling clothes: linen shirt, dark-blue short cloak, leather belt, and his old red sneakers from home. A plain beginner's sword at the hip.",
       "One hand on the hip, the other scratches the back of the head.", "ironic half smile", ["joy", "laugh", "angry", "shock", "thoughtful", "sad", "shy", "proud"])
sprite(H, "toru", "Тору",
       "Adult man, 25, a kind and stubborn warrior who was betrayed by his friends and now hides huge power. Short black hair, calm amber eyes with a faint slit pupil like a dragon, a small scar on the chin. Worn brown travelling jacket, dark shirt, old two-handed sword on his back.",
       "Stands relaxed, one hand on the strap of the sword.", "calm and guarded", ["smile", "laugh", "angry", "shock", "sad", "thoughtful"])
sprite(H, "sein", "Сэйн, «герой»",
       "Adult man, 24, handsome and vain leader of a famous party. Styled golden hair, green-grey eyes, spotless white and gold armour, short crimson cape, sword in a golden scabbard.",
       "Hand rests theatrically on the sword hilt, chin up.", "a perfect fake smile", ["smug", "angry", "shock", "rage"], back="pink")
sprite(H, "nei", "Неи, воин «Белых клыков»",
       "Adult man, 25, big muscular fighter. Short brown hair, square jaw, steel armour with a white fang emblem on the chest, large axe.",
       "The axe rests on his shoulder.", "a rude grin", ["laugh", "angry", "scared"])
sprite(H, "soara", "Соара, жрец «Белых клыков»",
       "Adult man, 23, slim cold priest. Neat teal hair to the shoulders, narrow eyes, white and gold priest robe down to the ankles, tall staff with a golden ring.",
       "Holds the staff with one hand, looks down his nose.", "polite contempt", ["smug", "shock", "angry"])
sprite(L, "kaede", "Каэдэ",
       "Girl, 16, shy white-haired beastfolk teenager, recovering from an illness. Long white hair, small white cat-like ears, golden eyes with vertical pupils. Loose modest lilac travelling dress to the ankles with long sleeves, warm knitted shawl, soft boots. Drawn as a sweet little-sister character for a family adventure story.",
       "Holds a small paper bundle of healing herbs with both hands.", "timid and curious", ["smile", "joy", "tired", "scared", "shock", "sad", "thoughtful"], back="pink")
sprite(L, "lisa", "Лиза, ведьма",
       "Adult woman, 24, arrogant witch. Long wavy red hair, violet eyes, wide-brimmed purple witch hat with an orange ribbon, elegant long purple mantle with a high collar, a large new ring on her finger.",
       "One hand adjusts the hat, the ring is clearly visible.", "contemptuous smile", ["smug", "angry", "rage", "shock", "shy"])
sprite(L, "mirel", "Мирэль, девушка из гильдии (запас для главы 1)",
       "Adult woman, 23, receptionist of the adventurers' guild. Chestnut hair in a bun with a quill stuck in it, freckles, round glasses, dark-green waistcoat over a white blouse, long skirt, a guild badge.",
       "Holds a stack of quest papers.", "polite working smile", ["joy", "shy", "angry", "shock", "love", "sad"], back="pink")
sprite(L, "sylvie", "Сильви, лучница (запас для главы 1)",
       "Adult elf woman, looks 25. Long pale-blonde braid, long ears with small silver rings, ice-blue eyes, white and blue ranger coat with long sleeves, trousers, high boots, a large bow on her back.",
       "Arms crossed.", "cool and unimpressed", ["smile", "angry", "shy", "love", "thoughtful", "laugh"])
sprite(L, "rhea", "Рея, капитан стражи Ливио (запас для главы 1)",
       "Adult woman, 27, captain of the city guard. Short dark hair, tanned skin, confident brown eyes, practical steel breastplate over a dark-red uniform coat, trousers, gloves, sword and a captain's cloak.",
       "One hand on the sword, the other holds a town pass with a wax seal.", "strict and attentive", ["smile", "laugh", "angry", "shy", "love", "sad"])
GESTURES = [
    ("angry", "frowns, small fangs show, hands on the hips, the tail lashes to the side"),
    ("confused", "head tilted, one eyebrow up, palms open: human customs make no sense to her"),
    ("gloomy", "dark offended look from under the brows, arms wrapped around herself, the tail curls around her boots"),
    ("indifferent", "bored half-closed eyes, looks at her own claws"),
    ("joy", "bright open smile with tiny fangs, both fists raised to the chest, the tail lifted"),
    ("laugh", "laughs loudly with closed eyes, one hand on the stomach"),
    ("love", "tender smile, light blush, holds the golden mark on the back of her hand close to the heart, looks at the viewer"),
    ("rage", "shouts, eyes glow amber, small flames around one clenched fist, hair lifted by the heat"),
    ("sad", "lowered eyes, hands folded in front, horns tilted down, the tail hangs"),
    ("scared", "eyes wide, steps back, both hands in front of her, the scales on the cheekbones stand up"),
    ("smug", "chin up, one eyebrow raised, a hand on the chest: a proud old race"),
    ("sorrow", "tears on the cheeks, one hand covers the mouth"),
    ("shock", "comic shock, mouth open, a small puff of smoke from the mouth"),
    ("thoughtful", "finger at the chin, looks aside and up"),
    ("shy", "looks away, red cheeks, hides behind the end of her own tail, comic"),
]
write(L, "flamira", "Фламира, девушка-дракон (Красный дракон после приручения)", f"""{ONE}
Attach the picture of the red dragon as a colour reference: she is the same dragon in human form.

## Character
Adult woman of the dragon race, looks 25: tall, strong, noble bearing, an adult face and adult proportions. She was the Red Dragon of the mountains and has just learned to be a human.
- Long wavy ruby-red hair to the waist, a few strands with golden ends.
- Amber eyes with vertical pupils, tiny fangs in the smile, pointed ears.
- Two curved golden horns, the same shape as the dragon's. A few small ruby scales on the cheekbones and on the backs of the hands. Short golden claws instead of nails.
- One long red scaly tail with golden edges, seen behind her at one side. No wings.
- Clothes, fully covering and majestic: a long crimson and dark-brown travelling coat dress with a high closed collar and long sleeves, scale pattern on the shoulders, golden trim; a wide leather belt; dark trousers and high boots. A short cape shaped like folded dragon wings.
- The dragon's jewellery: a heavy golden chain with a big ruby on the chest, golden bracelets on both wrists.
- A small glowing golden mark on the back of the right hand: the sign of the bond with the hero.

## Pose
Stands straight, one hand on the ruby pendant, the other relaxed at her side.
First image, `flamira.png`: calm, proud and a little curious look at the viewer.

{STYLE}

{rules("green", HUMAN + " The horns, the tail and the cape stay inside the picture too.")}
- No green colour on her at all. No fire or smoke touching the edges of the picture.

## Next images
After the first image, stop and wait. Each time I write "next", draw the next line from this list, again as ONE separate image:

""" + "\n".join(f"{n}. `flamira_{key}.png`: {what}." for n, (key, what) in enumerate(GESTURES, 2)) + """

Use the first image as the reference every time. Keep the same face, age, hair, horns, tail, outfit, jewellery, scale, light and background. Change the facial expression and the gesture: arms, hands, turn of the head and shoulders. The head stays at about the same height and size in every picture. Hands have five fingers. She is always fully dressed.""")
sprite(P, "merchant", "Торговец на тракте",
       "Adult man, 50, round cheerful travelling merchant. Grey moustache, red cap, brown coat with many pockets, a huge backpack with pots and herbs.",
       "Spreads his arms.", "worried", ["joy", "smug", "cry"], back="pink")
sprite(P, "healer", "Лекарь из аптеки Ливио",
       "Old woman, 65, small and energetic pharmacist. Grey hair in a tight bun, magnifying glasses on the forehead, dark apron with many bottles over a long dress.",
       "Holds a mortar with a pestle.", "serious, examining", ["smile", "angry", "sad"])
sprite(P, "guard", "Стражник у ворот",
       "Adult man, 35, tired city guard. Steel helmet, chain mail, red and grey tabard, spear, moustache.",
       "Leans on the spear.", "bored", ["shock", "angry", "laugh"])
BEAST = "The whole creature is visible with a small margin on every side."
sprite(M, "dog", "Чёрный демонический пёс",
       "Large demonic wolf-like hound, shaggy coal-black fur with dim violet smoke at the back, glowing red eyes, white fangs. Dangerous but a little silly.",
       "Side view, facing right, standing and growling.", "growls", [], frame=BEAST, wide="4:3")
sprite(M, "dog_leap", "Чёрный демонический пёс: присел перед прыжком",
       "The same large demonic hound: shaggy coal-black fur, dim violet smoke at the back, glowing red eyes, white fangs. Attach the picture `dog.png` as the reference.",
       "Side view, facing right, crouched very low, muscles tense, about to leap.", "about to jump", [], frame=BEAST, wide="4:3")
sprite(M, "goblin", "Гоблин-мародёр",
       "Small cowardly forest goblin, green skin, huge ears, big yellow eyes, a dented iron bucket instead of a helmet, a patched waistcoat with stolen buttons and spoons.",
       "Hugs a big sack of herbs and looks back over his shoulder.", "caught red-handed", ["scared", "joy", "cry", "smug"], back="pink", frame=BEAST)
sprite(M, "dragon", "Молодой Красный дракон",
       "Young red dragon, ten metres long, ruby scales with golden edges, huge wings, smoke from the nostrils, amber eyes. Majestic and dangerous.",
       "Flying, wings wide open, roaring, three-quarter view.", "roars", [], frame=BEAST, wide="16:9")
sprite(M, "slime", "Слизень (запас)",
       "Round semi-transparent blue slime with a lost adventurer's boot and a coin inside, two simple eyes.",
       "Bounces.", "naive smile", ["angry", "scared"], frame=BEAST)
sprite(M, "mimic", "Сундук-мимик (запас)",
       "Old wooden treasure chest with golden corners that is a monster: many teeth under the lid, a long purple tongue, one shining eye.",
       "Half open.", "tries to look like an ordinary chest", ["rage", "joy"], frame=BEAST)
sprite(M, "demon", "Офицер демонов (запас для главы 1)",
       "Adult male demon officer, looks 35. Pale violet skin, black curved horns, red eyes, black military coat with silver chains, a cane with a dark crystal.",
       "Bows mockingly with a hand on the chest.", "cold polite smile", ["smug", "angry", "rage", "shock"])
sprite(F, "spirit", "Карманный Дух-Ворчун",
       "Tiny round glowing pale-blue ghost the size of an apple, grumpy eyebrows, short arms, a miniature lantern and a tiny crooked top hat.",
       "Floats with crossed arms.", "grumpy", ["laugh", "shock", "smug", "scared"], frame=BEAST)
sprite(F, "owl", "Сова-часы, помощница Элии",
       "Small white owl with golden clock dials instead of eyes, a tiny postman bag and feathers with golden tips.",
       "Sits upright and holds a sealed letter in its beak.", "very official", ["shock", "angry", "tired"], frame=BEAST)
sprite(F, "foxfire", "Огненный лисёнок (запас)",
       "Small fluffy fox cub with a tail made of warm orange flame, big ears, golden eyes, a red ribbon on the neck.",
       "Sits and wraps the tail around its paws.", "curious", ["joy", "scared", "angry", "tired"], frame=BEAST)
sprite(F, "dragonling", "Дракончик (запас)",
       "Tiny chubby white dragon hatchling with a piece of eggshell on the head, small wings, sky-blue eyes.",
       "Sits and holds a sausage with both paws.", "delighted", ["laugh", "cry", "angry", "tired"], frame=BEAST)

A, I = "7-places", "7-places"
scene(A, "hall", "Чертог Богини", "An endless white marble hall in the sky. Tall white columns with gold, a throne made of soft clouds in the distance, golden clocks without hands floating under the ceiling, polished floor.", "Soft morning light, golden rays, tiny sparks in the air. Solemn and slightly funny.")
scene(A, "crossroads", "Перекрёсток на Земле", "A modern city crossroads in the evening, wet asphalt, a small shop with a lit window, a pedestrian crossing, blurred headlights far away. No readable signs.", "Blue evening after rain, the last quiet second before the story begins.")
scene(A, "meadow", "Луг за Бальсеем", "A wide flowering meadow near a medieval town. A big haystack at the left, a dirt path to the town with grey walls and red roofs in the distance, hills and pines.", "Clear sunny morning, cheerful adventure begins.")
scene(A, "tavern", "Дорога у таверны", "A country road in front of a cosy two-storey timber-framed roadside tavern with a red roof, a porch with steps, a hanging sign with a painted mug, barrels, a fence. The tavern stands at the right, the left side is open grass and bushes.", "Warm sunny day.")
scene(A, "road", "Тракт Бальсей — Арман", "A forest road between two kingdoms, a stone border marker, old pines, a wooden bridge over a stream, narrow animal paths into the bushes.", "Golden afternoon light between the trees.")
scene(A, "livio_gate", "Ворота Ливио", "The busy gate of a border town: high stone arch with open wooden gates, red banners, market stalls with spices and meat at the sides, a pharmacy with a hanging sign of a mortar (picture only), cobblestones, green mountains behind the roofs.", "Bright noon, lively and warm.")
scene(A, "mountains", "Горы у Ливио, логово дракона", "A rocky mountain pass with scorched stones, a huge cave entrance, molten gold glints inside, a broken bridge, clouds below.", "Red sunset, smoke, danger.")
scene(I, "tavern_inside", "Интерьер: таверна", "Inside a medieval tavern: wooden beams, long tables, a big fireplace, shelves with mugs, a stair to the rooms.", "Evening, warm firelight.")
scene(I, "inn_room", "Интерьер: комната в гостинице", "A small clean inn room: two single beds with patchwork blankets, a window with a view of the roofs, a table with a teapot and herbs, a washstand.", "Quiet early evening, candle light.")
scene(I, "pharmacy", "Интерьер: аптека", "A crowded fantasy pharmacy: hundreds of small drawers, hanging herbs, glass bottles that glow softly, a counter with scales.", "Soft daylight with dust in the air.")
scene(I, "guild", "Интерьер: гильдия авантюристов", "A big guild hall: a board with quest papers (no readable text), a long reception counter, trophies, stained glass windows, round tables.", "Busy bright daytime.")
scene(I, "dungeon", "Интерьер: подземелье", "Ancient ruins under the ground: carved arches, blue glowing crystals, a stone door with a round seal, puddles, roots in the ceiling.", "Dark, cold blue light, mysterious but not scary.")

GOLD = "a thin golden ring with four tiny gems"
icons("skills_ex", "Значки навыков EX (6 штук)", "a ring that shines from gold to pink and sky blue, with four tiny gems", [
    ("truck", "a small truck crossed by a bright shield flash"), ("magnet", "a horseshoe magnet with a small heart between its ends"), ("luck", "a golden die that falls on its corner, a sparkle above it"),
    ("blade", "a shining sword with a crooked halo"), ("storage", "a leather pouch with an infinite starry sky inside"), ("sync", "three stars joined by lines of light")])
icons("skills_sss", "Значки навыков SSS (12 штук)", "a ring that shines from violet to sky blue, with four tiny gems", [
    ("dash", "a lightning bolt with speed lines"), ("language", "two speech bubbles, one with a human mouth, one with an animal paw"), ("shield", "a comic shield that reflects a magic spark"),
    ("chef", "a chef hat above a steaming pot"), ("hidden", "a carnival mask"), ("flurry", "five crossing sword slashes"), ("tea", "a steaming cup of tea with a tiny halo"),
    ("detector", "an eye with a golden pupil that looks through a keyhole"), ("double", "two stars, one above the other, with an arrow up"), ("spirit", "a small grumpy ghost with a lantern"),
    ("charm", "a coin with a shy smiling face"), ("dragon", "a flame in the shape of a dragon head inside a shield"),
    ("oath", "a red dragon claw and a human hand clasped in an oath, a small golden flame above them, a broken circle of fire behind; the ring is gold, pink and sky blue")])
icons("items", "Значки вещей (9 штук)", GOLD, [
    ("bag", "a beginner's travelling bag"), ("sword", "a simple short sword"), ("ring", "a thin silver ring with a small stone"), ("potion", "a round bottle with a red potion"),
    ("fang", "a large black and white hound fang on a cord"), ("map", "a rolled map with a red dotted path"), ("pass", "a paper pass with a red wax seal, no readable text"), ("coin", "a gold coin with a star"),
    ("lock", "a closed old padlock")])
icons("battle", "Значки боя (4 штуки)", "a thin red-gold ring with four tiny gems", [
    ("bite", "open jaws with sharp fangs"), ("leap", "a curved arrow of a leap with claws"), ("stun", "three small stars circling"), ("dodge", "a boot with a wing")])
write("9-cover", "app_icon", "Значок игры", f"""Draw ONE picture: the app icon of a fantasy adventure game.

## Picture
A glowing blue magical window in a golden ornate frame with a crooked halo hanging on its corner. A tiny truck headlight glare is reflected in the glass.

{STYLE}

## Technical rules
- Square 1:1, at least 1024 px, the background fills the whole square (deep indigo with stars).
- The main object is in the centre and takes about 60% of the width, because phones cut the corners.
- No text, letters or watermark.""")
write("9-cover", "cover", "Обложка игры", f"""Приложи к промту четыре готовые картинки: главный герой, богиня Элия, Тору и красный дракон. Рисующая ИИ возьмёт с них лица и одежду.

---

Draw ONE picture: the key art of a comedic fantasy visual novel.
Use the attached pictures as exact references: 1 — the hero, 2 — the goddess Elia, 3 — Toru, 4 — the red dragon. Keep their faces, hair and clothes the same.

## Picture
A funny summoning accident high in the sky.
- **Centre right, largest:** the hero falls out of a round glowing rainbow portal towards the viewer, arms spread, mouth open in surprise, one red sneaker flying off his foot.
- **Upper right, behind him:** the silver-haired goddess Elia leans out of the portal up to the waist. She holds an open book with one hand and reaches for the hero with the other, horrified and apologising. Loose paper forms fly around her. Her halo hangs crooked.
- **Right, a little lower and smaller:** Toru falls next to the hero, calm and thoughtful, as if this happens every day.
- **Far away, lower middle, small:** the red dragon glides over the land.
- **Bottom:** a bright green meadow with haystacks, a winding road and a medieval town with red roofs and stone walls.

Clear depth: large hero, medium goddess and Toru, small dragon and town. Nobody covers another person's face.

## Light and mood
Warm morning sun from the upper right, blue sky with big soft clouds, golden sparks from the portal. Joyful, dynamic, funny, not scary.

{STYLE}

## Technical rules
- Landscape 16:9, at least 1920 × 1080 px. The picture fills the whole frame, no border.
- Leave the left third calm: only sky, soft clouds and distant land. The title and the menu will be there. No faces, hands or bright objects in that part.
- Keep all heads and hands away from the edges of the picture.
- Correct anatomy: two arms, two legs, five fingers on each hand.
- Everyone fully dressed.
- No text, letters, logo or watermark.""")

# Розділ 1: чого ще бракує. Усі борги розділів 1–5 складаються ще й одним файлом chapters-1-5.md.
FIRST = len(index)
sprite(P, "cook", "Повар: первая картинка уже есть, нужны только эмоции (приложите её)",
       "Adult man, 50, big kind-hearted inn cook. Round face, curly dark-brown beard, tall white hat, white apron over a burgundy shirt with rolled-up sleeves, a towel on the shoulder.",
       "Holds a large frying pan with both hands.", "friendly and proud of his kitchen", ["shock", "cry", "laugh", "love"])
sprite(P, "smith", "Кузнец: первая картинка уже есть, нужны только эмоции (приложите её)",
       "Adult man, 45, broad grumpy blacksmith. Bald, big ash-grey beard in two braids, leather apron over a dark shirt, thick gloves, a hammer on the belt, soot on the cheeks.",
       "Arms crossed.", "grumpy, looking from under the eyebrows", ["rage", "shock", "sad", "laugh"])
scene("7-places", "market", "Рынок Ливио (глава 1)", "The market square of a medieval fantasy town: rows of stalls with colourful striped awnings, clothes and hats on one side, a weapon stall with swords, shields and fans on the other, a small bakery with a big window of sweet buns, a wooden bench under a tree.", "Bright warm noon, lively and friendly.")
scene("7-places", "temple_gate", "Белый Храм снаружи (глава 1)", "An ancient white marble temple grown into a mountain cliff. Tall closed double doors with a golden sun-clock ornament without hands, wide steps, white columns covered with ivy, a quiet mountain meadow in front.", "Clear cool morning, solemn silence, a soft glow around the doors.")
scene("7-places", "temple_hall", "Зал Священного меча (глава 1)", "A long white marble hall inside the temple. Golden columns and large golden clocks without hands on the walls, as in a goddess's palace, but older and cracked. Lit torches along the walls, wide steps in the depth and an EMPTY stone pedestal with a narrow slot for a sword on top of them. A thin glowing outline of a secret niche in the wall behind the pedestal.", "Warm torchlight, golden dust in the air, mystery.")
scene("7-places", "luntatta", "Город авантюристов Лунтатта (глава 1)", "A busy square of an adventurers' city on hills: tall towers with bells, taverns with balconies, bridges between houses, banners, a big guild building with a crossed-swords emblem, a deep dark dungeon entrance fenced off in the distance.", "Golden late afternoon, joyful bustle, promise of adventure.")
scene("7-places", "mansion", "Богатый особняк Сэйна (глава 1)", "A luxurious private room in an expensive mansion: red velvet curtains, a gilded armchair like a throne, a table with a goblet and fruit, a huge mirror, a fireplace, a tall window with a night view.", "Evening, rich dark red and gold, a slightly sinister mood.")
icons("items_chapter1", "Значки вещей главы 1 (осталось 4)", GOLD, [
    ("meat", "a raw marbled steak with a sprig of rosemary"), ("fan", "an open battle fan made of thin dark metal blades with a violet tassel"),
    ("amulet", "a round golden amulet on a chain: a clock face without hands and a small blue star in the middle"), ("card", "a metal adventurer card with a crossed-swords emblem and one small star, no text")])
# Розділи 2–5. Герой із жестами: перша картинка й список поз, кожна — окремий малюнок.
def cast(folder, key, title, who, pose, first, gestures, back="green"):
    write(folder, key, title, f"""{ONE}

## Character
{who}

## Pose
{pose}
First image, `{key}.png`: {first}.

{STYLE}

{rules(back, HUMAN)}
- Always fully dressed, natural proportions, five fingers on each hand.

## Next images
After the first image, stop and wait. Each time I write "next", draw the next line from this list, again as ONE separate image:

""" + "\n".join(f"{n}. `{key}_{k}.png`: {what}." for n, (k, what) in enumerate(gestures, 2)) + """

Use the first image as the reference every time. Keep the same face, age, hair, outfit, scale, light and background. Change the facial expression and the gesture: arms, hands, turn of the head and shoulders. The head stays at about the same height and size in every picture.""")


def beast(key, title, who, pose, first, moods, wide="4:3", back="green", folder=M):
    """Чудовисько: чотири пози для бою."""
    lines = "\n".join(f"{n}. `{key}_{k}.png`: {what}." for n, (k, what) in enumerate(moods, 2))
    write(folder, key, title, f"""Draw ONE image with ONE creature. This is an enemy for the battles of a visual novel.

## Creature
{who}

## Pose
{pose}
First image, `{key}.png`: {first}.

{STYLE}
Dangerous but a little funny. No blood, no gore.

{rules(back, BEAST).replace("Portrait format 3:4, as large as you can, at least 1500 px high", f"Landscape format {wide}, as large as you can, at least 1920 px wide").replace("body facing the viewer. ", "")}
- The feet stand on one line near the bottom of the picture. No ground and no shadow under them.

## Next images
After the first image, stop and wait. Each time I write "next", draw the next line from this list, again as ONE separate image:

{lines}

Use the first image as the reference. Keep the same creature, colours, scale, light and background.""")


BATTLE_MOODS = lambda ready, hurt: [("indifferent", "stands calmly and watches, waiting for its turn"), ("rage", ready), ("scared", hurt)]
SECOND = len(index)
cast(L, "marianna", "Марианна Роан, дочь графа (главы 3–5) — важно",
     "Adult woman, 20, daughter of a count, a lively noble lady who dreams of real adventures. Long wavy golden hair with a pink ribbon, light-green eyes, warm open face. A long elegant soft-pink day dress with long sleeves, a high white lace collar and small golden buttons, a short cream cape with the family crest: a tower and a star.",
     "Hands folded in front of her, a small polite bow of the head.", "a warm welcoming smile", [
         ("joy", "beams with joy, hands clasped at the chest"), ("laugh", "laughs, covers her mouth with the fingers"), ("angry", "puffs her cheeks, fists at her sides, more cute than scary"),
         ("shock", "mouth open, both hands on the cheeks"), ("scared", "steps back, arms crossed in front of her"), ("sad", "eyes down, holds the edge of the cape"),
         ("sorrow", "tears in the eyes, a brave trembling smile"), ("shy", "looks aside, blushing, plays with a lock of hair"), ("love", "soft smile, light blush, one hand on the heart"),
         ("proud", "chin up, hand on the hip, a noble lady who has just won"), ("thoughtful", "finger at the lips, looks up"), ("confused", "head tilted, eyebrow up"),
         ("determined", "serious bright look, one fist raised"), ("gloomy", "looks to the side as if through a window, tired of rules")])
cast(L, "marianna_travel", "Марианна в дорожном костюме (главы 4–5)",
     "The same adult woman, 20, as in the attached picture `marianna.png`: long wavy golden hair, now in a high ponytail with a pink ribbon, light-green eyes. A practical adventurer outfit: a cream shirt with long sleeves, a dusty-rose fitted jacket buttoned to the neck, brown trousers, high boots, leather gloves, a light sword on the belt. A smudge of dust on one cheek.",
     "One hand on the hilt of the sword, stands straight and excited.", "a bright proud smile", [
         ("joy", "raises the sword hand in victory"), ("angry", "attack stance, the sword in front of her"), ("shock", "mouth open, hands up"), ("sad", "eyes down, holds the hilt with both hands"),
         ("shy", "looks aside, blushing, scratches her cheek"), ("love", "soft smile, hand on the heart"), ("laugh", "laughs with closed eyes")])
cast(L, "urara", "Урара, горничная S-ранга (главы 3–5) — важно",
     "Adult woman, 25, personal maid and bodyguard, a former S-rank adventurer. Straight black hair cut at the chin with one long braid at the side, narrow dark-violet eyes, pale calm face. A strict classic long maid uniform to the ankles: black dress with long sleeves and a high collar, white apron, white headband, dark gloves. Thin silver needles are hidden in the belt.",
     "Stands perfectly straight, hands folded over the apron.", "cold, attentive, unreadable", [
         ("smile", "the smallest possible smile, only the corners of the mouth"), ("joy", "a real gentle smile, eyes softened"), ("angry", "narrow eyes, three silver needles between the fingers"),
         ("rage", "leans forward, needles in both hands, a cold glare"), ("shock", "eyes wide, a hand at the mouth, composure lost"), ("scared", "reaches forward with one hand, worried for someone"),
         ("sad", "eyes lowered, a hand on her own shoulder"), ("shy", "looks away, blush on the pale cheeks, holds a small striped candy"), ("love", "warm look, light blush, hands on the heart"),
         ("proud", "chin slightly up, straightens a glove"), ("tired", "sighs with closed eyes, a white handkerchief in the hand"), ("thoughtful", "hand at the chin"),
         ("confused", "one eyebrow up"), ("laugh", "covers the mouth with the hand, shoulders shake, tries not to laugh")], back="green")
cast(L, "kaede_travel", "Каэдэ в походном костюме (главы 2–5) — важно",
     "The same girl as in the attached picture `kaede.png`: 16 years old, the same young face, height and childlike proportions. She is the little sister of the group in a family adventure story. Now she is healthy and strong: thicker long white hair with two thin braids, white fox ears standing up, golden eyes, healthy pink cheeks, and one enormous fluffy white fox tail, almost as big as she is — a comic detail. Practical modest travel clothes: a white shirt with a high collar and long sleeves, a lilac knee-long coat, dark warm trousers, soft leather boots, a short warm cape. In her hand a battle fan of thin dark metal with a violet tassel.",
     "Holds the closed fan with both hands, the tail stands up behind her.", "a shy but proud smile", [
         ("joy", "jumps a little, the tail up, a happy open smile"), ("laugh", "laughs with closed eyes, hugs her own tail"), ("angry", "puffed cheeks, hands on the hips, the tail fluffed like a brush"),
         ("rage", "opens the fan with a sharp gesture, snowflakes and wind around it"), ("shock", "the ears and the tail stand straight up, mouth open"), ("scared", "hides behind her own tail, only the eyes are visible"),
         ("sad", "ears down, looks at the floor"), ("shy", "embarrassed, hides the lower half of the face behind the open fan, friendly and comic"), ("proud", "chin up, the open fan on the shoulder"),
         ("thoughtful", "taps the closed fan on the chin, one ear turned aside"), ("grateful", "small bow, eyes shining"), ("cook", "wears a big apron over the clothes and proudly holds a ladle")], back="pink")
cast(G, "elia_mini", "Мини-Элия, проекция богини (глава 5)",
     "A tiny chibi projection of the goddess Elia from the attached picture `elia.png`, as big as a hand: big head, long silver hair, big blue eyes, a crooked golden halo, long white and sky-blue dress. She glows softly and floats in the air.",
     "Floats with the arms spread wide.", "triumphant: she finally made it", [
         ("joy", "spins with closed eyes and a huge smile"), ("angry", "stamps the air with a tiny foot, puffed cheeks"), ("cry", "comic streams of tears"), ("shock", "halo flies off the head"),
         ("shy", "hides behind her own hair, blushing"), ("sweet", "hugs a bun as big as herself")])
cast(P, "roan", "Граф Роан (главы 3–5)",
     "Adult man, 48, a noble and kind ruler of a tourist city. Short ash-blond hair with grey temples, neat beard, green eyes, straight back. Dark-green long coat with golden embroidery, white neckcloth, a medallion with a tower and a star.",
     "One hand behind the back, the other on the medallion.", "reserved kind smile", [
         ("joy", "opens the arms wide"), ("shock", "both eyebrows up, hand on the heart"), ("tired", "covers the face with one palm: his daughter again"), ("angry", "frowns, hand raised"),
         ("sorry", "deep grateful bow"), ("smug", "a barely visible sly smile"), ("sad", "looks aside, worried")])
cast(P, "sebas", "Себас, дворецкий (главы 3–4)",
     "Adult man, 68, perfect old butler. Smoothly combed silver hair, thin moustache, monocle, black tailcoat, white gloves, a folded towel over the forearm.",
     "Bows slightly with a hand on the chest.", "impeccably polite", [("smile", "a small fatherly smile"), ("shock", "the monocle falls out"), ("proud", "chin up, holds a silver tray")])
cast(P, "tailor", "Портниха из Лунтатты (глава 2)",
     "Adult woman, 58, sleepy and grumpy tailor woken up at dawn. Messy grey-red hair with pins and pencils in it, round glasses, a nightcap, a dark dressing gown over a long nightdress to the floor, a measuring tape around the neck.",
     "Holds big scissors and yawns.", "sleepy and annoyed", [("angry", "points the scissors at the viewer"), ("shock", "glasses slip down the nose"), ("love", "melted by a compliment, hand on the cheek"), ("proud", "holds up a finished coat")])
cast(P, "jonathan", "Джонатан Рокбелл, тайный агент (глава 5)",
     "Adult man, 42, president of a transport company and a secret royal agent. Slim, neat red hair, a thin well-groomed red moustache, sharp brown eyes. Dark-blue business frock coat, waistcoat with a watch chain, a ring with a tiny crown.",
     "Holds a coffee cup in one hand and a sealed letter in the other.", "a pleasant business smile", [
         ("smug", "a mysterious smile, finger at the lips"), ("shock", "coffee splashes out of the cup"), ("angry", "serious, hands on the desk edge"), ("joy", "raises the cup"), ("scared", "hides behind a folder of papers")])
cast(P, "king", "Король Армана (глава 5)",
     "Adult man, 60, a calculating and wise king. Short dark-grey beard, tired intelligent grey eyes, a simple thin golden crown, a deep-blue mantle with white fur over a dark uniform, a sceptre.",
     "Stands with the sceptre, looks straight at the viewer.", "calm, sees through people", [
         ("smile", "a rare warm smile"), ("proud", "solemnly raises the sceptre"), ("angry", "a cold stern look"), ("shock", "leans back, the crown slips"), ("laugh", "laughs loudly")])
cast(P, "bandit", "Главарь разбойников (глава 3)",
     "Adult man, 38, chief of mountain bandits. Bandana, a patch over a perfectly healthy eye (the patch is slightly lifted), stubble, a fur vest over a patched shirt, a notched curved sword.",
     "Points the sword at the viewer.", "tries to look terrifying", [("shock", "the eye patch falls off"), ("scared", "drops the sword, hands up"), ("cry", "begs on his knees")])

beast("rat", "Пещерная крыса-гигант (глава 2)", "A cave rat as big as a calf: grey-brown shaggy fur, round pink ears, two big front teeth, a miner's lamp stolen and tied to its head.",
      "Side view, facing right, on all fours.", "bares its teeth", BATTLE_MOODS("crouched low, about to jump", "dizzy, sits on its tail, eyes crossed"))
beast("wolfrider", "Гоблин на волке (глава 2)", "A small green goblin in a cooking-pot helmet rides a big grey wolf with a rope instead of reins. He holds a wooden spear.",
      "Side view, facing right, the whole wolf and rider.", "charges with a battle cry", BATTLE_MOODS("the wolf crouches for a leap, the goblin points the spear forward", "the wolf sits down, the goblin hangs upside down from the saddle"), back="pink")
beast("skeleton", "Проклятый скелет (глава 2)", "A cursed skeleton knight: old bones with a dim blue flame in the eye sockets, a rusty helmet, a torn cape, a round shield and a sword.",
      "Full body, three-quarter view, facing right.", "raises the sword", BATTLE_MOODS("leans back for a wide swing", "the skull has turned backwards, it looks for it with its hands"), wide="1:1")
beast("minotaur", "Минотавр (глава 2)", "A huge dark-brown minotaur, muscular, with golden rings on the horns, a leather kilt with metal plates, bracers and a giant axe.",
      "Full body, three-quarter view, facing right.", "roars", BATTLE_MOODS("lowers the horns, ready to charge, steam from the nostrils", "sits on the floor and holds its head, small stars around"), wide="1:1")
beast("mushroom", "Ходячий гриб (глава 4)", "A walking mushroom as tall as a child: a fat pale leg with two short feet, a wide purple cap with white dots, a grumpy face, a small cloud of violet spores.",
      "Full body, facing right.", "stamps and puffs spores", BATTLE_MOODS("swells up like a balloon before a spore burst", "the cap has slipped over the eyes"), wide="1:1")
beast("golem", "Голем из руин (глава 4)", "An ancient ruin golem built of white stone blocks and pieces of columns, light-blue glowing runes and one round glowing eye, moss on the shoulders, one fist bigger than the other.",
      "Full body, three-quarter view, facing right.", "raises the big fist", BATTLE_MOODS("winds up with the big fist, the runes shine brightly", "one arm has fallen off and it looks at it in surprise"), wide="1:1")
beast("demon_soldier", "Солдат-демон (глава 3)", "Adult demon soldier: dark-violet skin, short curved horns, heavy black armour with red lines, a curved sword.",
      "Full body, three-quarter view, facing right.", "a threatening shout", BATTLE_MOODS("the sword is raised high over the head", "frozen up to the waist in a block of ice, embarrassed"), wide="1:1")
beast("kraken", "Слизистый похититель (глава 3)", "A giant slime monster four metres tall: a semi-transparent dark-teal jelly dome with many long thick arms, two stupid yellow eyes, a lost helmet, a lantern and a street sign without text inside its body. The arms are EMPTY, nobody is caught.",
      "Front view, the arms are spread to the sides.", "roars like a bubbling kettle", BATTLE_MOODS("all the arms are raised for a strike", "melts into a puddle with sad eyes"), wide="16:9", back="pink")
beast("ceratops", "Цератопс с фургоном (глава 5)", "A huge three-horned riding dinosaur, sandy-orange skin with brown stripes, a big frill painted with a blue ornament, a leather harness with bells and a torn rope.",
      "Side view, facing right.", "runs in panic", [("indifferent", "stands calmly and chews a flower"), ("joy", "sits like a dog and wags the short tail"), ("scared", "stops hard with all four feet, eyes wide")], wide="16:9")
beast("ant", "Муравей Смерти (глава 5)", "A Death Ant one metre long: glossy black armour with thin red lines, big jaws, six strong legs, ember-red eyes.",
      "Side view, facing right.", "opens the jaws", BATTLE_MOODS("raised on the back legs, about to strike", "lies on its back, the legs in the air"))
beast("ant_queen", "Королева Муравьёв Смерти (глава 5) — босс", "A giant armoured ant queen: black and crimson plates, a natural crown of horns on the head, a huge striped body, green acid shines between the jaws. Majestic and arrogant.",
      "Side view, facing right, the head is raised high.", "a royal, furious roar", BATTLE_MOODS("draws the head back to spit acid, the throat glows green", "the crown has slipped over one eye, offended"), wide="16:9", back="pink")
beast("panta", "Панта, летающая подушка (главы 4–5) — важно", "A round fluffy flying creature as big as a pillow, white like fresh bread, with big crystal-blue eyes, tiny paws, no wings, two small ears like bread crusts.",
      "Front view, floats in the air.", "a curious look", [
          ("joy", "eyes closed from happiness, cheeks pink"), ("laugh", "rolls in the air"), ("scared", "puffed up twice as big, eyes wide"), ("soap", "covered with soap foam, panicking, a duck of foam on the head"),
          ("angry", "puffed cheeks, tiny frown"), ("sleep", "sleeps flat like a real pillow"), ("carry", "stretched into a long soft oval, ready to carry a rider")], wide="1:1", back="pink", folder=F)
beast("rozuke", "Розуке, дух-хранитель героя (глава 5) — важно", "A slim flexible smoky-silver spirit animal, something between a ferret and a little dragon: long body of soft silver smoke, golden eyes, tiny horns, a golden rune on the forehead, sparks at the tail.",
      "Three-quarter view, floats in an S-shape, facing right.", "a calm mysterious look", [
          ("joy", "purrs with closed eyes, sparks around"), ("sneeze", "sneezes a cloud of golden sparks"), ("rage", "attack: bared teeth, the body flares with silver fire"), ("scared", "curled into a ring, only the eyes are visible"),
          ("sleep", "curled like a bracelet, sleeping"), ("proud", "chest forward, head high")], wide="1:1", folder=F)

K = "7-places"
scene(K, "dungeon_upper", "Подземелье: верхние этажи (глава 2)", "A wide damp stone corridor of an underground labyrinth: rough walls, wooden supports, torches, puddles, a stair going down in the depth.", "Dim orange torchlight, more adventure than horror.")
scene(K, "dungeon_camp", "Привал на 20-м этаже: дыра до звёзд (глава 2)", "A big round cave hall. In the ceiling there is a perfectly round melted hole that goes straight up through many floors, and at the end of it a small circle of the night sky with stars. Edges of the hole glow red like cooling lava. A small camp fire with a pot at the left.", "Warm campfire below, silver starlight falls through the hole. Beautiful and very funny.")
scene(K, "dungeon_core", "Зал Ядра подземелья (глава 2)", "A huge round hall at the bottom of the labyrinth: smooth dark stone with thin glowing lines, broken columns in a circle, a big light-blue crystal floats high in the centre.", "Solemn blue light, silence, floating dust of light.")
scene(K, "crater", "Кратер вместо подземелья, ночь (глава 2)", "The bottom of a gigantic round vertical pit with bare stone walls thirty floors high, seen from below. Far above is a circle of the starry sky and tiny lights of the city at the edge.", "Midnight, cold moonlight, absolute emptiness.")
scene(K, "crater_day", "Площадь Лунтатты у края дыры, день (глава 2)", "A square of a fantasy city with towers and balconies; in the middle, instead of the dungeon entrance, there is an enormous black round hole fenced with a thin rope and a crooked little fence.", "Clear noon, a peaceful city and an absurd hole.")
scene(K, "atelier", "Ателье портнихи (глава 2)", "A cosy crowded tailor's shop: dress forms with half-sewn coats, shelves of colourful fabric, spools of thread, a big mirror, a folding screen, a working table with a sewing candle.", "Very early morning, pink dawn light in the window.")
scene(K, "mountain_road", "Горный тракт в Эйнарк (глава 3)", "A wide road along a mountain slope: pines, wild flowers, a low stone fence, a deep blue valley and a white city with ancient towers far away. An elegant white carriage without horses stands at the right edge of the road.", "Clear summer day, fresh air.")
scene(K, "roan_house", "Особняк графа Роана, сад (глава 3)", "A three-storey white stone mansion with a dark-green roof, a wide garden with roses, trimmed bushes, a fountain and a straight light path to the door.", "Soft golden afternoon.")
scene(K, "guest_room", "Гостевые покои с огромной кроватью (главы 3–4)", "A bright guest room of a noble house: a gigantic soft bed with a mountain of pillows and a canopy, tall windows to the garden, a carpet, a tea table.", "Sunny day, comfort and luxury.")
scene(K, "einark", "Площадь Эйнарка со статуей (глава 3)", "The main square of a bright tourist city: white houses, sweet shops with striped awnings, flowers, parts of ancient walls with carved stone faces, and a tall statue of a knight in heavy armour in the depth.", "Joyful sunny day.")
scene(K, "einark_pit", "Та же площадь после обвала (глава 3)", "The same square as in the attached picture `bg_einark.png`, but the statue is broken, there is a deep dark pit in the middle, cracked paving, dust in the air, overturned stalls. No people.", "The sun through a cloud of dust, alarm.")
scene(K, "ruins", "Подземные руины Великой расы (главы 3–4)", "A long underground hall of a lost civilisation: white stone, tall smooth columns with thin light-blue glowing lines, two damaged statues of tall figures without faces, roots in the ceiling.", "Dark, quiet blue glow, mystery.")
scene(K, "ruins_bridge", "Каменный мост и подземный канал (глава 3)", "A wide stone bridge over an underground water channel, ice walls along both sides of the bridge, huge iron gates with a horned emblem at the end.", "Cold blue light, reflections in the water.")
scene(K, "demon_hall", "Зал подрывника (глава 3)", "A large underground hall with black banners, cracked columns, barrels, chalk plans on the walls without readable text, traces of explosions on the floor, a round platform in the middle.", "Red lamps and violet smoke, theatrical villain mood.")
scene(K, "mushroom_hall", "Грибной зал (глава 4)", "An underground hall overgrown with hundreds of mushrooms of all sizes, glowing violet spores in the air, ancient columns covered with moss, a hidden stone door half open in the depth.", "Violet and green glow, beautiful but suspicious.")
scene(K, "treasury", "Сокровищница Великой расы (глава 4)", "An untouched ancient treasury: white stone shelves with crystal bottles, vases, smooth chests, strange golden devices; a soft stone stand with two nests in the centre, both empty.", "Clean golden and light-blue glow.")
scene(K, "roan_office", "Кабинет графа Роана (глава 4)", "A noble study: a heavy dark desk, shelves with ancient finds, a globe, a fireplace, a tall window, double doors.", "Warm evening lamps.")
scene(K, "dining", "Столовая особняка (главы 4–5)", "A bright dining hall of a noble mansion: a long table with a white cloth, fruit, bread and a big tureen of soup, chairs, paintings of landscapes, windows to the garden.", "Cheerful morning light.")
scene(K, "camp_forest", "Лесная поляна, привал (глава 5)", "A sunny forest clearing near the road: an old oak, soft grass, a camp fire with a pot, bags and blankets, small patches of frost on the grass at one side.", "Quiet warm noon.")
scene(K, "capital_gate", "Ворота Королевской Столицы (глава 5)", "A majestic white city wall with a giant open gate, blue and golden banners, towers and the royal palace on the hill behind, a wide road with market carts at the sides.", "Bright day, solemn and lively.")
scene(K, "rockbell_office", "Кабинет Рокбелла (глава 5)", "An expensive office of a transport company: a map of trade routes on the wall without readable text, models of carts and ships, a leather sofa, a coffee set on a low table, a big window to the capital.", "Morning light, smell of coffee.")
scene(K, "ant_forest", "Лес у муравейника (глава 5)", "A gloomy forest with fallen trees and hills of black earth, a huge round tunnel entrance leading underground, frost at its edges.", "Grey light, tense silence.")
scene(K, "ant_nest", "Камера Королевы муравьёв (глава 5)", "An enormous underground chamber with round tunnels in the walls, amber glowing resin, columns of earth, a high throne-like mound in the centre.", "Amber light and deep shadows, a boss arena.")
scene(K, "throne", "Тронный зал Армана (глава 5)", "A grand throne room: white and blue marble, tall stained glass windows, blue banners with a golden crown, a long blue carpet, a raised throne in the depth. The throne is empty.", "Solemn golden light from the windows.")

icons("items_chapter2_5", "Значки вещей глав 2–5 (12 штук)", GOLD, [
    ("mask_ring", "a thin silver ring with a tiny carnival mask instead of a stone"), ("elixir", "a tall crystal bottle with a rainbow liquid and a golden stopper"), ("antidote", "a small green-blue bottle with a mushroom crossed out by a leaf"),
    ("shampoo", "an ancient elegant bottle with foam bubbles"), ("cloak", "a dark hooded cloak, half with snowflakes and half with flames on the hem"), ("egg", "a large smooth white egg with a warm golden glow"),
    ("letter", "a folded letter with a dark-green wax seal: a tower"), ("whitegold", "a stack of white-gold coins with a crown"), ("seal", "a silver smoky spiral mark on the back of a hand"),
    ("candy", "a striped round candy in a paper wrap with a ribbon"), ("medal", "a golden star medal of a hero on a blue ribbon"), ("contract", "a rolled contract with a small golden crown seal, no readable text")])
icons("battle_chapter2_5", "Значки намерений врагов (3 штуки)", "a thin red ring with four tiny gems", [
    ("spores", "a violet cloud of mushroom spores"), ("acid", "a splash of bright acid drops"), ("bomb", "a round magical bomb with a short burning fuse")])

GROUPS = [("А. Главные новые герои — начните с них", ("marianna", "urara", "kaede_travel", "panta", "rozuke", "marianna_travel", "elia_mini")),
          ("Б. Места главы 2", ("dungeon_upper", "dungeon_camp", "dungeon_core", "crater", "crater_day", "atelier")),
          ("В. Места главы 3", ("mountain_road", "roan_house", "guest_room", "einark", "einark_pit", "ruins", "ruins_bridge", "demon_hall")),
          ("Г. Места глав 4 и 5", ("mushroom_hall", "treasury", "roan_office", "dining", "camp_forest", "capital_gate", "rockbell_office", "ant_forest", "ant_nest", "throne")),
          ("Д. Противники", ("rat", "wolfrider", "skeleton", "minotaur", "demon_soldier", "kraken", "mushroom", "golem", "ceratops", "ant", "ant_queen")),
          ("Е. Остальные жители", ("roan", "jonathan", "king", "tailor", "bandit", "sebas")),
          ("Ж. Долги главы 1", tuple(k for f, k, t in index[FIRST:SECOND] if f != "8-icons")),
          ("З. Значки", ("items_chapter1", "items_chapter2_5", "battle_chapter2_5"))]
where = {k: (f, t) for f, k, t in index[FIRST:]}
assert sorted(where) == sorted(k for _, keys in GROUPS for k in keys)
body, plan = "", ""
# Готові місця й герої з емоціями зникають зі списку самі; у кухаря й коваля є перший малюнок, лишилися емоції.
images = pathlib.Path(__file__).parent.parent / "game/images"
for title, keys in GROUPS:
    keys = [k for k in keys if not (images / f"bg {k}.jpg").exists() and len(list((images / "pose" / k).glob("*.webp"))) < 6]
    plan += f"\n**{title}**\n" + "".join(f"- [ ] {where[k][1]} — `{k}`\n" for k in keys)
    body += f"\n\n# {title}\n" + "".join("\n---\n\n" + (out / where[k][0] / f"{k}.md").read_text("utf-8").replace("# ", "## Файл: ", 1).replace("\n## ", "\n### ") for k in keys)
(out / "chapters-1-5.md").write_text(f"""# Чего не хватает для глав 1–5

Каждый раздел ниже — отдельный запрос. Копируйте от строки «Файл» до черты, потом пишите `next`, пока список поз не кончится.

- Чтобы стиль совпал, к первому запросу приложите нашу готовую картинку (для девушек — Элию или Мирэль) и допишите: `Same art style as this image, but a different character`.
- Где в тексте сказано `attached picture`, приложите названную картинку.
- Присылайте группами: один герой — одно сообщение. Имена файлов не важны.
- Идите сверху вниз: пока картинки нет, в игре стоит похожая или тёмный силуэт, так что играть можно сразу.

## Список
{plan}
{body}
""", "utf-8")

names = {"1-gods": "Боги", "2-heroes": "Герои", "3-girls": "Девушки", "4-people": "Жители", "5-monsters": "Монстры", "6-familiars": "Фамильяры", "7-places": "Пейзажи и интерьеры", "8-icons": "Значки", "9-cover": "Обложка и значок игры"}
rows = []
for folder, name in names.items():
    rows.append(f"\n## {name}\n")
    rows += [f"- `{folder}/{key}.md` — {title}" for f, key, title in index if f == folder]
(out / "00-READ-ME.md").write_text("""# Как рисовать

1. Откройте файл, скопируйте весь текст в рисующую ИИ. Получите первую картинку.
2. Пишите `next` — она нарисует следующую эмоцию или значок из списка.
3. Чтобы все были в одном стиле, начните с **Элии**, а к остальным прикладывайте её картинку и допишите: `Same art style as this image, but a different character`.
4. Фон у героев зелёный или розовый — как написано в файле. Я его вырежу сам.
5. Присылайте картинки группами: один герой — одно сообщение. Порядок эмоций любой.

**Сначала нужны для пролога:** elia, toru, kaede, lisa, sein, nei, soara, merchant, dog, dog_leap, goblin, dragon, spirit; места hall, meadow, tavern, road, livio_gate. Значки уже есть временные, их можно потом. Помеченное «запас» пригодится в следующих главах.
""" + "\n".join(rows) + "\n", "utf-8")
print(len(index), "файлів")
