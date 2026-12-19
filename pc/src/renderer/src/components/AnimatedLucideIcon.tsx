import {
    Bell, CalendarDays, Clapperboard, Crown, Gamepad2, Image, MessageSquare, Music,
    Newspaper, Phone, Search, Server, Shield, Swords, Target, UserRound, Users, UsersRound,
    type LucideIcon,
} from 'lucide-react';
import { ModuleIcon } from '@/components/gc/module-icon';

const names = new Map<LucideIcon, string>([
    [Bell, 'bell'], [CalendarDays, 'calendar-days'], [Clapperboard, 'clapperboard'],
    [Crown, 'crown'], [Gamepad2, 'gamepad-2'], [Image, 'image'], [MessageSquare, 'message-circle'],
    [Music, 'music'], [Newspaper, 'newspaper'], [Phone, 'phone'], [Search, 'search'],
    [Server, 'server'], [Shield, 'shield'], [Swords, 'swords'], [Target, 'target'],
    [UserRound, 'user-round'], [Users, 'users-round'], [UsersRound, 'users-round'],
]);

export function AnimatedLucideIcon({ icon, active, size = 20, className }: {
    icon: LucideIcon; active?: boolean; size?: number; className?: string;
}) {
    return <ModuleIcon animated name={names.get(icon) ?? ''} fallbackIcon={icon} active={active} size={size} className={className} />;
}
