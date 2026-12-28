import { type PointerEvent, useEffect, useState } from 'react';
import { type Area, cropArea, dragArea } from '../../../main/pure';

type Point = { x: number; y: number };
const at = (e: PointerEvent): Point => ({ x: e.clientX, y: e.clientY });

/** Завмерлий знімок монітора: обвели — готово, Esc чи права кнопка — скасувати. */
export function SnipView() {
    const [image, setImage] = useState<string | null>(null);
    const [from, setFrom] = useState<Point | null>(null);
    const [to, setTo] = useState<Point | null>(null);
    useEffect(() => {
        let url: string | null = null;
        void window.gamecon.snip.image().then((bytes) => {
            if (!bytes) return;
            url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'image/jpeg' }));
            setImage(url);
        });
        return () => {
            if (url) URL.revokeObjectURL(url);
        };
    }, []);
    const view = { width: window.innerWidth, height: window.innerHeight };
    const area: Area | null = from && to ? dragArea(from, to, view) : null;
    const done = (): void => {
        // Випадковий клік не рахуємо: людина ще вибирає.
        if (area && cropArea(area, view)) void window.gamecon.snip.done(area);
        setFrom(null);
        setTo(null);
    };
    return (
        <div
            className="fixed inset-0 cursor-crosshair touch-none overflow-hidden bg-black select-none"
            onPointerDown={(e) => {
                if (e.button !== 0) return void window.gamecon.snip.done(null);
                e.currentTarget.setPointerCapture(e.pointerId);
                setFrom(at(e));
                setTo(at(e));
            }}
            onPointerMove={(e) => from && setTo(at(e))}
            onPointerUp={done}
        >
            {image && <img src={image} alt="" draggable={false} className="pointer-events-none absolute inset-0 h-full w-full" />}
            {area ? (
                <div
                    className="pointer-events-none absolute"
                    style={{ left: `${area.x * 100}%`, top: `${area.y * 100}%`, width: `${area.width * 100}%`, height: `${area.height * 100}%`, boxShadow: '0 0 0 100vmax rgb(0 0 0 / 0.55)', outline: '2px solid #fff' }}
                />
            ) : (
                <div className="pointer-events-none absolute inset-0 grid place-items-center bg-black/55">
                    <p className="rounded-2xl bg-black/70 px-5 py-3 text-center text-[15px] text-[#fff]">
                        Обведіть, що надіслати
                        <span className="mt-0.5 block text-[13px] text-[#fff]/70">Esc — скасувати</span>
                    </p>
                </div>
            )}
        </div>
    );
}
