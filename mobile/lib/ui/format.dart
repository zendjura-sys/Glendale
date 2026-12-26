import 'package:material_ui/material_ui.dart';
import '../api.dart';
import '../i18n.dart';

// ───────────────────────── Час ─────────────────────────

String clock(dynamic iso) {
  final raw = text(iso);
  final dt = raw == null ? null : DateTime.tryParse(raw)?.toLocal();
  if (dt == null) return '';
  return '${dt.hour.toString().padLeft(2, '0')}:${dt.minute.toString().padLeft(2, '0')}';
}

final _monthsShort = [tr('січ.'), tr('лют.'), tr('бер.'), tr('квіт.'), tr('трав.'), tr('черв.'), tr('лип.'), tr('серп.'), tr('вер.'), tr('жовт.'), tr('лист.'), tr('груд.')];

final monthsGenitive = [tr('січня'), tr('лютого'), tr('березня'), tr('квітня'), tr('травня'), tr('червня'), tr('липня'), tr('серпня'), tr('вересня'), tr('жовтня'), tr('листопада'), tr('грудня')];

/// Множина: форми українські («друг / друзі / друзів»), переклад — ті самі три форми через «|».
String plural(int n, String one, String few, String many) {
  final translated = I18n.lookup('$one|$few|$many')?.split('|');
  if (translated != null && translated.length == 3 && I18n.locale != 'uk') {
    // Більшість мов: 1 — однина, решта — множина; слов’янські — як українська.
    const slavic = {'pl', 'cs', 'sk', 'ru', 'be', 'hr', 'sr', 'bs', 'sl'};
    final primary = I18n.locale.split('-').first;
    if (!slavic.contains(primary)) return n == 1 ? translated[0] : translated[2];
    one = translated[0];
    few = translated[1];
    many = translated[2];
  }
  final mod10 = n % 10;
  final mod100 = n % 100;
  if (mod10 == 1 && mod100 != 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

/// «щойно», «5 хвилин тому», «сьогодні о 00:38», «вчора о 12:00», «3 жовт. о 14:02».
String ago(dynamic iso) {
  final raw = text(iso);
  final dt = raw == null ? null : DateTime.tryParse(raw)?.toLocal();
  if (dt == null) return '';
  final now = DateTime.now();
  final diff = now.difference(dt);
  if (diff.inSeconds < 60) return tr('щойно');
  if (diff.inMinutes < 60) return tr('{inMinutes} {v} тому', {'inMinutes': diff.inMinutes, 'v': plural(diff.inMinutes, 'хвилину', 'хвилини', 'хвилин')});
  if (diff.inHours < 12) return tr('{inHours} {v} тому', {'inHours': diff.inHours, 'v': plural(diff.inHours, 'годину', 'години', 'годин')});
  final time = clock(raw);
  if (DateUtils.isSameDay(dt, now)) return tr('сьогодні о {time}', {'time': time});
  if (DateUtils.isSameDay(dt, now.subtract(const Duration(days: 1)))) return tr('вчора о {time}', {'time': time});
  final date = '${dt.day} ${_monthsShort[dt.month - 1]}${dt.year == now.year ? '' : ' ${dt.year}'}';
  return tr('{date} о {time}', {'date': date, 'time': time});
}

/// Коротка мітка для списку чатів: «13:32», «вчора», «3 жовт.».
String shortStamp(dynamic iso) {
  final raw = text(iso);
  final dt = raw == null ? null : DateTime.tryParse(raw)?.toLocal();
  if (dt == null) return '';
  final now = DateTime.now();
  if (DateUtils.isSameDay(dt, now)) return clock(raw);
  if (DateUtils.isSameDay(dt, now.subtract(const Duration(days: 1)))) return tr('вчора');
  return '${dt.day} ${_monthsShort[dt.month - 1]}';
}

String fullDate(dynamic iso) {
  final raw = text(iso);
  final dt = raw == null ? null : DateTime.tryParse(raw)?.toLocal();
  if (dt == null) return '';
  return tr('{day} {v} {year} р.', {'day': dt.day, 'v': monthsGenitive[dt.month - 1], 'year': dt.year});
}

String duration(dynamic seconds) {
  final total = seconds is num ? seconds.round() : int.tryParse('$seconds') ?? 0;
  final h = total ~/ 3600;
  final m = (total % 3600) ~/ 60;
  final s = (total % 60).toString().padLeft(2, '0');
  return h > 0 ? '$h:${m.toString().padLeft(2, '0')}:$s' : '$m:$s';
}

/// Коротке число, як на сайті: 999 → 999, 1 000 → 1K, 15 300 → 15,3K, 1 000 000 → 1M.
String compact(dynamic value) {
  final n = value is num ? value.toInt() : int.tryParse('$value') ?? 0;
  final abs = n.abs();
  final sign = n < 0 ? '−' : '';
  for (final (at, suffix) in const [(1000000000, 'B'), (1000000, 'M'), (1000, 'K')]) {
    if (abs >= at) {
      final scaled = abs / at;
      final factor = scaled < 100 ? 10 : 1;
      final cut = (scaled * factor).floor() / factor;
      final text = cut == cut.truncateToDouble() ? cut.toInt().toString() : cut.toStringAsFixed(1).replaceAll('.', ',');
      return '$sign$text$suffix';
    }
  }
  return '$sign$abs';
}

int intOf(dynamic value, [int fallback = 0]) => value is int ? value : (value is num ? value.toInt() : int.tryParse('$value') ?? fallback);

Map<String, dynamic> mapOf(dynamic value) => value is Map ? Map<String, dynamic>.from(value) : <String, dynamic>{};

final _maskCache = <String, RegExp?>{};

/// Мат зірочками, якщо людина ввімкнула «Приховувати образливі слова» (шаблон приходить із сервера).
String maskProfanity(String value, String? pattern) {
  if (pattern == null || pattern.isEmpty || value.isEmpty) return value;
  final re = _maskCache.putIfAbsent(pattern, () {
    try {
      return RegExp(pattern, unicode: true, caseSensitive: false);
    } catch (_) {
      return null;
    }
  });
  if (re == null) return value;
  return value.replaceAllMapped(re, (m) {
    final word = m[0]!;
    return word.substring(0, 1) + '*' * (word.length - 1 < 1 ? 1 : word.length - 1);
  });
}

/// Місяць і рік: «бер. 2026».
String monthYear(dynamic iso) {
  final dt = DateTime.tryParse('$iso')?.toLocal();
  return dt == null ? '' : '${_monthsShort[dt.month - 1]} ${dt.year}';
}
