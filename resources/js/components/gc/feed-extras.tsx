export type TomorrowEvent = {
    key: string;
    kind: string;
    title: string;
    starts_at: string;
    type_label: string;
    where: { name: string; url: string } | null;
    image: string | null;
};
