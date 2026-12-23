import 'package:material_ui/material_ui.dart';

/// Режим для дальтоників (App\Support\ColorVision): `none`, `protanopia`, `deuteranopia`, `tritanopia`.
/// Береться з `me.prefs.color_vision`; від нього залежать `green` і `danger` у theme.dart,
/// а статус на аватарі отримує ще й значок (півмісяць — неактивний, риска — не турбувати).
String colorVision = 'none';

const colorVisionModes = ['none', 'protanopia', 'deuteranopia', 'tritanopia'];

/// Червоно-зелена сліпота: «добре» — синє, «погано» — помаранчеве.
bool get redGreenSafe => colorVision == 'protanopia' || colorVision == 'deuteranopia';

/// Колір «добре / онлайн» за режимом.
Color cvdGood(Color normal) => redGreenSafe ? const Color(0xFF3B82F6) : (colorVision == 'tritanopia' ? const Color(0xFF34D399) : normal);

/// Колір «погано / помилка» за режимом.
Color cvdBad(Color normal) => redGreenSafe ? const Color(0xFFF97316) : normal;

/// Чи малювати значок поверх кольору (будь-який режим, крім звичайного).
bool get cvdMarks => colorVision != 'none';
