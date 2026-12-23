export type NewcomerData = {
    day: number;
    days: number;
    done: number;
    total: number;
    steps: { key: string; done: boolean; href: string }[];
    /** Свій заголовок з A/B-тесту адмінки (вже готовий текст, без перекладу). */
    title?: string | null;
};
