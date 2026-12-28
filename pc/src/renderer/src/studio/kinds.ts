import { Camera, Image as ImageIcon, Monitor, Palette, SquareStack, Type, AppWindow, Target, Vote, Timer, Film, Globe, Hash } from 'lucide-react';
import { type SourceKind } from './engine';

export const KIND: Record<SourceKind, { label: string; icon: typeof Monitor }> = {
    screen: { label: 'Екран', icon: Monitor },
    window: { label: 'Вікно', icon: AppWindow },
    camera: { label: 'Камера', icon: Camera },
    image: { label: 'Картинка', icon: ImageIcon },
    media: { label: 'Медіа', icon: Film },
    browser: { label: 'Браузер', icon: Globe },
    text: { label: 'Текст', icon: Type },
    color: { label: 'Колір', icon: Palette },
    goals: { label: 'Цілі ефіру', icon: Target },
    poll: { label: '«Ставка ефіру»', icon: Vote },
    timer: { label: 'Таймер', icon: Timer },
    counter: { label: 'Лічильник', icon: Hash },
    scene: { label: 'Сцена', icon: SquareStack },
};
