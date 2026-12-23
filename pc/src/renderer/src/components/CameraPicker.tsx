import { ChevronUp } from 'lucide-react';
import { Room } from 'livekit-client';
import { useState } from 'react';

export function CameraPicker({ room }: { room: Room | null }) {
    const [devices, setDevices] = useState<MediaDeviceInfo[] | null>(null);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);

    async function choose(id?: string) {
        if (!room || busy) return;
        setBusy(true);
        setError('');
        try {
            if (!id) {
                const inputs = await Room.getLocalDevices('videoinput', true);
                if (!inputs.length) throw new Error();
                setDevices(inputs);
            } else {
                if (!await room.switchActiveDevice('videoinput', id)) throw new Error();
                setDevices(null);
            }
        } catch {
            setError('Камера недоступна. Перевірте дозвіл і запустіть потрібну камеру.');
        } finally {
            setBusy(false);
        }
    }

    return (
        <div className="relative">
            <button type="button" title="Вибрати камеру" aria-expanded={!!devices} disabled={busy || !room}
                className="rounded-full p-1 text-white/70 hover:bg-white/10" onClick={() => void choose()}>
                <ChevronUp size={16} />
            </button>
            {(devices || error) && <>
                <button type="button" className="fixed inset-0 z-40" aria-label="Закрити вибір камери"
                    onClick={() => { setDevices(null); setError(''); }} />
                <div className="absolute bottom-full left-1/2 z-50 mb-3 max-h-56 w-56 -translate-x-1/2 overflow-auto rounded-xl bg-zinc-900 p-2 text-sm shadow-xl ring-1 ring-white/10">
                    {devices?.map((device, i) => (
                        <button key={device.deviceId} type="button" disabled={busy}
                            className="block w-full truncate rounded-lg px-3 py-2 text-left hover:bg-white/10 aria-pressed:text-gc-accent"
                            aria-pressed={room?.getActiveDevice('videoinput') === device.deviceId}
                            onClick={() => void choose(device.deviceId)}>
                            {device.label || 'Камера ' + (i + 1)}
                        </button>
                    ))}
                    {error && <p role="alert" className="p-2 text-rose-300">{error}</p>}
                </div>
            </>}
        </div>
    );
}
