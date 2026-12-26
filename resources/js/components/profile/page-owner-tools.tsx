import type { Auth } from '@/types/auth';
import { m as motion } from 'motion/react';
import { Link, router } from '@inertiajs/react';
import { AuthorStatsButton } from '@/components/profile/author-stats';
import { EmbedButton } from '@/components/gc/embed-button';
import { Camera, Grid3x3, Video, X } from 'lucide-react';
import { tr } from '@/lib/i18n';
import type { Props } from '@/components/profile/profile-types';
import { Uploader } from '@/components/profile/cover-uploader';

/** Інструменти власника під шестернею. */
export function ProfileOwnerTools({
    reduce,
    profile,
    pixelOn,
    videoCoverOn,
    auth,
}: {
    reduce: boolean | null;
    profile: Props['profile'];
    pixelOn: boolean;
    videoCoverOn: boolean;
    auth: Auth;
}) {
    return (
        <motion.div
            id="profile-tools"
            initial={reduce ? { opacity: 0 } : { opacity: 0, height: 0 }}
            animate={reduce ? { opacity: 1 } : { opacity: 1, height: 'auto' }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, height: 0 }}
            className="overflow-hidden"
        >
            <div className="mb-3 flex flex-wrap gap-2 px-4">
                {!profile.is_private && (
                    <EmbedButton path={`/widget/u/${profile.username}`} />
                )}
                <AuthorStatsButton />
                {pixelOn && (
                    <Link
                        href="/settings/pixel-avatar"
                        className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[var(--gc-l2)] px-3 text-xs font-semibold text-white transition hover:bg-[var(--gc-l3)]"
                    >
                        <Grid3x3 className="size-3.5" />
                        {tr('Піксель-аватар')}
                    </Link>
                )}
                <Uploader
                    field="cover"
                    url="/me/cover"
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[var(--gc-l2)] px-3 text-xs font-semibold text-white transition hover:bg-[var(--gc-l3)]"
                >
                    <Camera className="size-3.5" />
                    {tr('Змінити обкладинку')}
                </Uploader>
                {videoCoverOn &&
                    new Date(auth.user?.plus_until ?? 0).getTime() >
                        Date.now() && (
                        <>
                            <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl bg-[var(--gc-l2)] px-3 text-xs font-semibold text-white transition hover:bg-[var(--gc-l3)]">
                                <Video className="size-3.5" />
                                {profile.cover_video_url
                                    ? tr('Інше відео')
                                    : tr('Відеообкладинка')}
                                <input
                                    type="file"
                                    accept="video/mp4,video/webm"
                                    hidden
                                    onChange={(event) => {
                                        const file = event.target.files?.[0];
                                        if (file)
                                            router.post(
                                                '/me/cover-video',
                                                {
                                                    video: file,
                                                },
                                                {
                                                    forceFormData: true,
                                                    preserveScroll: true,
                                                },
                                            );
                                    }}
                                />
                            </label>
                            {profile.cover_video_url && (
                                <button
                                    type="button"
                                    onClick={() =>
                                        router.delete('/me/cover-video', {
                                            preserveScroll: true,
                                        })
                                    }
                                    className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[var(--gc-l2)] px-3 text-xs font-semibold text-white transition hover:bg-[var(--gc-l3)]"
                                >
                                    <X className="size-3.5" />
                                    {tr('Прибрати відео')}
                                </button>
                            )}
                        </>
                    )}
            </div>
        </motion.div>
    );
}
