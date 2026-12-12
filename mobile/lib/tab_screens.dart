import 'package:flutter/widgets.dart';

import 'chat.dart';
import 'cinema.dart';
import 'clans.dart';
import 'communities.dart';
import 'discussions.dart';
import 'events.dart';
import 'extras.dart';
import 'families.dart';
import 'feed.dart';
import 'games.dart';
import 'gamify.dart';
import 'party.dart';
import 'people.dart';
import 'phone.dart';
import 'photos.dart';
import 'servers.dart';

/// Корені вкладок доку, які оболонка тримає живими ([KeptTabs]); «Музика» — ні: її пігулки
/// читають адресу маршруту.
final Map<String, Widget Function()> keptTabScreens = {
  '/feed': () => const FeedScreen(),
  '/messages': () => const MessagesScreen(),
  '/friends': () => const FriendsScreen(tab: 'all'),
  '/people': () => const PeopleScreen(initial: ''),
  '/profile': () => const ProfileScreen(),
  '/communities': () => const CommunitiesScreen(),
  '/photos': () => const PhotosScreen(key: ValueKey(null), username: null),
  '/cinema': () => const CinemaScreen(key: ValueKey(null), query: null),
  '/events': () => const EventsScreen(),
  '/moments': () => const MomentsScreen(),
  '/phone': () => const PhoneScreen(key: ValueKey(null), dial: null),
  '/quests': () => const QuestsScreen(),
  '/discussions': () => const DiscussionsScreen(),
  '/cards': () => const CardsScreen(),
  '/saved': () => const SavedScreen(),
  '/families': () => const FamiliesScreen(),
  '/servers': () => const ServersScreen(),
  '/party': () => const PartyBoardScreen(),
  '/games': () => const GamesScreen(),
  '/clans': () => const ClansScreen(game: null),
};
