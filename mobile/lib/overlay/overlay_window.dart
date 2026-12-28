import 'dart:ui' show Offset, Rect, Size;

import 'package:flutter_overlay_window/flutter_overlay_window.dart';
import 'package:gc_overlay_picker/gc_overlay_picker.dart';

/// Вікно оверлею поверх гри. Уся робота з Android — тут, щоб логіку можна було перевірити тестами.
class OverlayWindow {
  static OverlayWindow instance = OverlayWindow();

  Future<bool> active() => FlutterOverlayWindow.isActive();

  /// Події вікна в рушії оверлею: shown (показали), screen (повернули екран), closed (прибрали).
  void listen(void Function(String event, Size? screen)? listener) =>
      FlutterOverlayWindow.onWindowEvent(listener == null ? null : (event, data) => listener(event, _size(data)));

  /// Повідомлення від головного застосунку.
  Stream<dynamic> get messages => FlutterOverlayWindow.overlayListener;

  Size? _size(Object? data) {
    if (data is! Map) return null;
    final w = (data['width'] as num?)?.toDouble() ?? 0, h = (data['height'] as num?)?.toDouble() ?? 0;
    return w > 0 && h > 0 ? Size(w, h) : null;
  }

  Future<Size?> screen() async {
    final p = await FlutterOverlayWindow.getScreenSize();
    return p.x > 0 && p.y > 0 ? Size(p.x, p.y) : null;
  }

  /// Поставити вікно: місце, розмір, чи тягнеться пальцем і чи приймає клавіатуру — одним кадром.
  Future<void> place(Rect rect, {required bool drag, required bool keyboard}) => FlutterOverlayWindow.updateOverlay(
    x: rect.left.round(),
    y: rect.top.round(),
    width: rect.width.ceil(),
    height: rect.height.ceil(),
    enableDrag: drag,
    // Крапля не забирає фокус у гри; відкрита панель приймає клавіатуру.
    flag: keyboard ? OverlayFlag.focusPointer : OverlayFlag.defaultFlag,
  );

  Future<Offset> position() async {
    final p = await FlutterOverlayWindow.getOverlayPosition();
    return Offset(p.x, p.y);
  }

  Future<void> visible(bool on) => FlutterOverlayWindow.setOverlayVisible(visible: on);

  Future<void> close() => FlutterOverlayWindow.closeOverlay();

  Future<({bool allowed, bool own, String? game})> foreground() => GcOverlayPicker.foreground();

  Future<bool> open(String url) => GcOverlayPicker.open(url);
}
