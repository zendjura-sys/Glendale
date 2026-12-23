import { DisconnectReason, VideoQuality, type Room } from 'livekit-client';

/** Паузи між спробами повернутись в ефір: разом близько чотирьох хвилин (сервер закриває покинутий ефір за п’ять). */
export const RETURN_DELAYS = [1_000, 2_000, 4_000, 8_000, 15_000, 30_000, 30_000, 60_000, 60_000];

/** Ефір закрили навмисно чи відкрили на іншому пристрої — повертатись нема куди. */
export function isFinal(reason: DisconnectReason | undefined): boolean {
    return reason === DisconnectReason.CLIENT_INITIATED || reason === DisconnectReason.DUPLICATE_IDENTITY || reason === DisconnectReason.ROOM_DELETED || reason === DisconnectReason.PARTICIPANT_REMOVED;
}

/** Пробуємо, доки не вийде: done — повернулись, ended — ефіру вже немає, failed — спроби скінчились. */
export async function comeBack(attempt: () => Promise<'done' | 'ended'>, wanted: () => boolean, delays = RETURN_DELAYS, wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))): Promise<'done' | 'ended' | 'failed' | 'dropped'> {
    for (const ms of delays) {
        await wait(ms);
        if (!wanted()) return 'dropped';
        try {
            return await attempt();
        } catch {
            // Мережі ще немає — наступна спроба.
        }
    }
    return 'failed';
}

/** Запасні шари відео: глядач зі слабким інтернетом отримує менший, а не завислу картинку. */
export function spareLayers(height: number, bitrate: number): { width: number; height: number; kbps: number }[] {
    const all = [
        { width: 640, height: 360, kbps: 600 },
        { width: 1280, height: 720, kbps: 2000 },
    ];
    return all.filter((l) => l.height < height && l.kbps < bitrate);
}

/** Найвища якість, яку просимо в сервера: економно чи до найкращої (далі він сам зменшує під канал). */
export function capQuality(room: Room | null, low: boolean): void {
    room?.remoteParticipants.forEach((p) => p.videoTrackPublications.forEach((pub) => pub.isSubscribed && pub.setVideoQuality(low ? VideoQuality.LOW : VideoQuality.HIGH)));
}
