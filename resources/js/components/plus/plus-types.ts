import type { GiftGroups } from '@/components/billing/group-gift';
import type { FamilyCard } from '@/types';
import type { HouseholdState } from '@/components/plus/shared-plans';

type State = {
    active: boolean;
    until: string | null;
    /** Автопродовження збереженою карткою (Білінг). */
    /** Доступ дає партнерська програма, а не покупка. */
    by_partner?: boolean;
    renewal: {
        id: number;
        product: string;
        payer_id: number;
        failed: boolean;
    } | null;
};

export type Style = {
    name?: string;
    frame?: string;
    motion?: string;
    theme?: string;
    accent?: string;
    fx?: string;
    header?: string;
    font?: string;
    color?: string;
};

export type Props = {
    state: State;
    style: Style;
    options: {
        names: Record<string, string[]>;
        frames: Record<string, string[]>;
        accents: Record<string, string[]>;
        effects: string[];
        fonts?: Record<string, string>;
        headers: string[];
        motions?: string[];
        themes?: Record<string, string[]>;
    };
    products: Record<string, { available: boolean }>;
    families: (FamilyCard & { state: State; style: Style })[];
    /** GameCon+ на 5 акаунтів (№215). */
    household?: HouseholdState;
    title: {
        name: string | null;
        color: string;
        next_change: string | null;
        colors: string[];
    };
    trial?: { days: number; available: boolean; used: boolean };
    friends?: { username: string; name: string; avatar_url: string | null }[];
    gift_groups?: GiftGroups;
    sent_gifts?: {
        id: number;
        days: number;
        status: 'scheduled' | 'delivered' | 'cancelled';
        deliver_at: string | null;
        delivered_at: string | null;
        recipient: { name: string; username: string } | null;
    }[];
    payments: {
        id: number;
        product: string;
        amount: number;
        currency: string;
        status: string;
        receipt_url: string | null;
        created_at: string;
    }[];
};
