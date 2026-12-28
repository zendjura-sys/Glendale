import '../api.dart';

// Розділи сайту, яких бракувало застосунку (1:1 з сайтом, той самий міст `/api/v1/site/*`):
// теми (#тег), статті, знижки й роздачі, беклог ігор, вікі, календар і канали спільнот,
// генератор ніків, посилання в профілі, тип акаунта, мем-мейкер і піксельна аватарка.

String siteDate(dynamic iso, {bool time = true}) {
  final at = DateTime.tryParse(text(iso) ?? '')?.toLocal();
  if (at == null) return '';
  String two(int v) => v.toString().padLeft(2, '0');
  return '${two(at.day)}.${two(at.month)}.${at.year}${time ? ' ${two(at.hour)}:${two(at.minute)}' : ''}';
}
