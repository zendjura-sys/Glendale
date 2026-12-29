import 'dart:async';
import 'package:material_ui/material_ui.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../api.dart';
import '../core/widgets/arctic_glass/arctic_glass.dart';
import '../community_shell.dart';
import '../decline_sheet.dart';
import '../state.dart';
import '../theme.dart';
import '../ui/shared_art.dart';
import '../widgets.dart';
import '../leader.dart';
import '../i18n.dart';
import 'bits.dart';

// ───────────────────────── Публічна сторінка й заявка ─────────────────────────

class FamilyIdentityBanner extends StatelessWidget {
  const FamilyIdentityBanner({required this.family, required this.slug, this.onSettings, this.member = false, this.slim = false, super.key});

  /// Лише рядок з емблемою й назвою — без обкладинки й цифр (усередині розділів).
  final bool slim;
  final Map<String, dynamic> family;
  final String slug;
  final VoidCallback? onSettings;
  final bool member;

  @override
  Widget build(BuildContext context) {
    final server = text(mapOf(family['server'])['name']);
    final count = intOf(family['members_count']);
    final verified = family['verified'] == true || family['status'] == 'verified';
    final identity = CommunityIdentity(
      logo: ArtLanding.place(context, FamilyLogo(family: family, size: 52)),
      tag: null,
      name: text(family['name']) ?? '',
      verified: verified,
      meta: [if (text(family['tag']) != null) '[${family['tag']}]', server ?? tr('Сім’я')].join(' · '),
      shareUrl: '${Api.root}/families/$slug',
      onSettings: onSettings,
    );
    if (slim) return identity;
    return Glass(
      radius: 24,
      padding: EdgeInsets.zero,
      child: Column(children: [
        ClipRRect(
          borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
          child: Stack(children: [
            // Обкладинка сама тане до прозорості й переходить у скло картки — без суцільної заливки,
            // тож на межі з рядком статистики немає лінії (у світлій і темній темах).
            Positioned.fill(child: ShaderMask(
              blendMode: BlendMode.dstIn,
              shaderCallback: (rect) => const LinearGradient(
                begin: Alignment.topCenter,
                end: Alignment.bottomCenter,
                colors: [Colors.black, Colors.black, Colors.transparent],
                stops: [0, .35, 1],
              ).createShader(rect),
              child: text(family['cover_url']) != null
                  ? NetImage(text(family['cover_url']))
                  : Image.asset('assets/brand/families.webp', fit: BoxFit.cover),
            )),
            // М’яка підкладка під назвою: найщільніша посередині, до низу знову прозора.
            Positioned.fill(child: DecoratedBox(decoration: BoxDecoration(
              gradient: LinearGradient(begin: Alignment.topCenter, end: Alignment.bottomCenter,
                colors: palette.isLight
                    ? const [Color(0x00edf3ff), Color(0x8cedf3ff), Color(0x00edf3ff)]
                    : const [Color(0x00090f22), Color(0x99090f22), Color(0x00090f22)],
                stops: const [.1, .6, 1]),
            ))),
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 90, 6, 14),
              child: identity,
            ),
          ]),
        ),
        Padding(
          padding: const EdgeInsets.symmetric(vertical: 8, horizontal: 8),
          child: Row(children: [
            // Закрита сім’я не каже, скільки людей у складі.
            if (family['members_count'] != null) StatColumn(compact(count), plural(count, 'Учасник', 'Учасники', 'Учасників'), icon: LucideIcons.usersRound),
            if (member && family['treasury'] != null)
              StatColumn(hryvniaShort(family['treasury']), tr('Скарбниця'), icon: LucideIcons.wallet)
            else if (family['is_recruiting'] == true && family['status'] != 'suspended')
              Expanded(child: Center(child: Pill(label: tr('Набір відкрито'), color: palette.isLight ? const Color(0xff086548) : green))),
          ]),
        ),
      ]),
    );
  }
}

class FamilyPublic extends StatelessWidget {
  const FamilyPublic({required this.slug, required this.data, required this.onChanged, super.key});
  final String slug;
  final Map<String, dynamic> data;
  final Future<void> Function() onChanged;

  Future<void> _apply(BuildContext context) async {
    final nickname = TextEditingController();
    final staticId = TextEditingController();
    final note = TextEditingController();
    // Тест за статутом: відповіді — індекси варіантів, сервер перевіряє й не пустить без проходження.
    final quiz = maps(mapOf(data['charter'])['quiz']);
    final pass = intOf(mapOf(data['charter'])['pass'], 80);
    final answers = List<int?>.filled(quiz.length, null);
    final sent = await showGcSheet<bool>(
      context,
      title: tr('Заявка на вступ'),
      subtitle: tr('Офіцери сім’ї побачать ваш RP-нік і Static ID.'),
      builder: (sheet) => StatefulBuilder(
        builder: (sheet, setSheet) => SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(16, 4, 16, 20),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          if (quiz.isNotEmpty) ...[
            Text(tr('Тест за статутом'), style: body(15, weight: FontWeight.w700)),
            Text(tr('Потрібно {pass}% правильних відповідей. Статут — у вкладці «Статут» сім’ї.', {'pass': pass}), style: body(12, color: muted)),
            const SizedBox(height: 8),
            for (var i = 0; i < quiz.length; i++) ...[
              Text('${i + 1}. ${text(quiz[i]['q']) ?? ''}', style: body(13.5, weight: FontWeight.w600)),
              RadioGroup<int>(
                groupValue: answers[i],
                onChanged: (v) => setSheet(() => answers[i] = v),
                child: Column(children: [
                  for (final (j, option) in (quiz[i]['options'] is List ? quiz[i]['options'] as List : const []).indexed)
                    RadioListTile<int>(value: j, dense: true, contentPadding: EdgeInsets.zero, title: Text('$option', style: body(13))),
                ]),
              ),
            ],
            const SizedBox(height: 10),
          ],
          GcField(controller: nickname, label: tr('Нік: Ім’я_Прізвище')),
          const SizedBox(height: 10),
          GcField(controller: staticId, label: 'Static ID', keyboard: TextInputType.number),
          const SizedBox(height: 10),
          GcField(controller: note, label: tr('Кілька слів про себе (необов’язково)'), maxLines: 4, minLines: 2),
          const SizedBox(height: 16),
          PrimaryButton(
            label: tr('Надіслати заявку'),
            onPressed: () async {
              final ok = await attempt(sheet, () => AppScope.read(sheet).session.api.post(familyPath(slug, 'apply'), {
                    'rp_nickname': nickname.text.trim(),
                    'static_id': staticId.text.trim(),
                    'note': note.text.trim(),
                    if (quiz.isNotEmpty) 'quiz': [for (final a in answers) a],
                  }));
              if (ok && sheet.mounted) Navigator.pop(sheet, true);
            },
          ),
        ]),
      ),
      ),
    );
    if (sent == true) await onChanged();
  }

  @override
  Widget build(BuildContext context) {
    final family = mapOf(data['family']);
    final leaders = maps(data['leaders']);
    final application = data['application'] is Map ? mapOf(data['application']) : null;
    final status = text(application?['status']);
    final decline = application?['decline'] is Map ? mapOf(application!['decline']) : null;
    return ScreenScroll(
      belowHeader: true,
      onRefresh: onChanged,
      children: [
        FamilyIdentityBanner(family: family, slug: slug),
        const SizedBox(height: 12),
        if (data['minimal'] == true)
          Padding(
            padding: const EdgeInsets.only(bottom: 12),
            child: EmptyState(icon: LucideIcons.lock, title: tr('Це закрита сім’я'), text: tr('Склад, опис і справи бачать лише свої. Вступити можна за запрошенням від керівництва.')),
          )
        else if (status != 'pending')
          JoinGuide(kind: 'family', mode: family['is_recruiting'] == true && family['status'] != 'suspended' ? 'request' : 'closed'),
        Glass(
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            CardTitle(tr('Про сім’ю'), icon: LucideIcons.bookOpen),
            const SizedBox(height: 10),
            if (text(family['description']) != null) ...[
              Text(text(family['description'])!, style: body(14, color: soft).copyWith(height: 1.5)),
              const SizedBox(height: 12),
            ],
            Text(tr('Створена {v}', {'v': fullDate(family['created_at'])}), style: body(12.5, color: muted)),
            const SizedBox(height: 14),
            if (status == 'pending') ...[
              Text(tr('Заявку надіслано як {v}. Офіцери розглянуть її найближчим часом.', {'v': application!['display']}), style: body(13.5, color: gold)),
              const SizedBox(height: 10),
              GhostButton(
                label: tr('Відкликати заявку'),
                icon: LucideIcons.undo2,
                onPressed: () async {
                  if (await attempt(context, () => AppScope.read(context).session.api.delete(familyPath(slug, 'apply')))) await onChanged();
                },
              ),
            ] else if (family['status'] == 'suspended')
              Text(tr('Сім’ю призупинено.'), style: body(13.5, color: muted))
            else if (family['is_recruiting'] == true) ...[
              if (decline != null) Padding(padding: const EdgeInsets.only(bottom: 10), child: DeclinedNote(data: decline)) else if (status == 'declined' || status == 'kicked' || status == 'left') Padding(padding: const EdgeInsets.only(bottom: 8), child: Text(status == 'declined' ? tr('Попередню заявку відхилено.') : tr('Ви вже були в цій сім’ї.'), style: body(12.5, color: muted))),
              if (text(decline?['retry_at']) == null) PrimaryButton(label: tr('Подати заявку'), icon: LucideIcons.userRoundCheck, onPressed: () => _apply(context)),
            ] else ...[
              if (decline != null) Padding(padding: const EdgeInsets.only(bottom: 10), child: DeclinedNote(data: decline)),
              Text(tr('Набір зараз закрито.'), style: body(13.5, color: muted)),
            ],
          ]),
        ),
        if (leaders.isNotEmpty) ...[
          const SizedBox(height: 12),
          Glass(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              CardTitle(tr('Керівництво'), icon: LucideIcons.crown),
              const SizedBox(height: 10),
              LayoutBuilder(builder: (context, box) {
                final columns = box.maxWidth >= 310 && MediaQuery.textScalerOf(context).scale(14) < 17 ? 2 : 1;
                return Wrap(spacing: 8, runSpacing: 8, children: [
                  for (final m in leaders)
                    SizedBox(width: (box.maxWidth - (columns - 1) * 8) / columns, child: MemberTile(member: m)),
                ]);
              }),
            ]),
          ),
        ],
      ],
    );
  }
}

class MemberTile extends StatelessWidget {
  const MemberTile({required this.member, this.trailing, this.subtitle, super.key});
  final Map<String, dynamic> member;
  final Widget? trailing;
  final String? subtitle;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      borderRadius: BorderRadius.circular(14),
      onTap: text(member['username']) == null ? null : () => context.push('/u/${member['username']}'),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 8, horizontal: 4),
        child: Row(children: [
          Avatar(url: text(member['avatar_url']), name: text(member['nickname']) ?? '?', size: 42, online: member['is_online'] == true),
          const SizedBox(width: 12),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              FitText(text(member['display']) ?? '', style: body(14, weight: FontWeight.w600)),
              const SizedBox(height: 3),
              Wrap(spacing: 6, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [
                if (member['is_owner'] == true) const Icon(LucideIcons.crown, size: 14, color: gold),
                RankPill(rank: member['rank'], title: text(member['rank_title'])),
                if (text(member['duties']) != null) Text(text(member['duties'])!, style: body(11.5, color: muted)),
                if (subtitle != null) Text(subtitle!, style: body(11.5, color: muted)),
              ]),
            ]),
          ),
          ?trailing,
        ]),
      ),
    );
  }
}
