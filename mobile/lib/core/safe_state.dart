import 'package:flutter/widgets.dart';

/// Основа всіх екранів і віджетів зі станом.
///
/// У збірці для людей `setState`, `context` і навіть `context.mounted` на закритому екрані падають
/// з «Null check operator used on a null value»: запит триває, людина вже пішла далі. Тут закритий
/// екран мовчки ігнорує `setState`, а `context` лишається останнім відомим — і чесно каже `mounted == false`.
abstract class SafeState<T extends StatefulWidget> extends State<T> {
  late BuildContext _context;

  @override
  BuildContext get context => mounted ? _context = super.context : _context;

  @override
  @mustCallSuper
  void initState() {
    super.initState();
    _context = super.context;
  }

  @override
  void setState(VoidCallback fn) {
    if (mounted) super.setState(fn);
  }
}
