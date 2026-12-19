import 'package:flutter/foundation.dart' show TargetPlatform, defaultTargetPlatform, kIsWeb;

/// На чому працює GameCon: телефон (Android/iOS) і годинник (Wear OS). Для ПК є окрема програма
/// (`pc/`, Electron) — Flutter-збірок для Windows/Linux більше немає; [isDesktop] лишився для
/// перевірок у спільному коді й на телефоні завжди false.
// defaultTargetPlatform — справжня ОС на пристрої, а в тестах — телефон (flutter test), тож тести
// перевіряють інтерфейс телефона навіть на Linux-машині CI.
bool get isDesktop => !kIsWeb && const {TargetPlatform.windows, TargetPlatform.linux, TargetPlatform.macOS}.contains(defaultTargetPlatform);

bool get isMobile => !kIsWeb && (defaultTargetPlatform == TargetPlatform.android || defaultTargetPlatform == TargetPlatform.iOS);

bool get isAndroid => !kIsWeb && defaultTargetPlatform == TargetPlatform.android;

/// Покупки за баланс сайту: на ПК — як на сайті; в Android — лише Google Play Billing (правила Google Play).
bool get siteBilling => isDesktop;
