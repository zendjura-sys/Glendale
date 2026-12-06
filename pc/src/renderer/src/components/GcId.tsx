import { Check, Copy } from 'lucide-react';
import { useState } from 'react';
import { useMe } from '@/lib/me';
import { GcIdLogo } from './GcIdMark';

export { GcIdLogo };

export type GcIdSummary = {
    id: string;
    username: string;
    email: string;
    email_verified: boolean;
    two_factor: boolean;
    methods: { provider: string; label: string; connected: boolean; account: string | null }[];
    apps: string[];
};

/** GC ID у налаштуваннях: номер, способи входу й застосунки — той самий акаунт, що на сайті. */
export function GcIdCard() {
    const { me } = useMe();
    const [copied, setCopied] = useState(false);
    const gcid = (me as unknown as { gcid?: GcIdSummary } | null)?.gcid;
    if (!gcid) return null;
    return (
        <div className="rounded-2xl bg-white/[0.04] p-4 ring-1 ring-white/10">
            <div className="flex items-center">
                <span className="flex-1">
                    <GcIdLogo size={24} />
                </span>
                <button
                    type="button"
                    onClick={() => {
                        void navigator.clipboard.writeText(gcid.id);
                        setCopied(true);
                        window.setTimeout(() => setCopied(false), 1800);
                    }}
                    className="flex items-center gap-1.5 rounded-lg px-2 py-1 font-mono text-xs text-white/60 hover:bg-white/10"
                    aria-label="Скопіювати номер GC ID"
                >
                    {copied ? <Check size={13} /> : <Copy size={13} />} {gcid.id}
                </button>
            </div>
            <p className="mt-2 text-xs text-white/50">Один акаунт для всього GameCon: {gcid.apps.join(', ')}.</p>
            <div className="mt-3 flex flex-wrap gap-1.5">
                {gcid.methods.map((m) => (
                    <span key={m.provider} className={`rounded-full px-2.5 py-1 text-xs ring-1 ${m.connected ? 'bg-[#6b8afd]/15 text-white ring-[#6b8afd]/40' : 'text-white/40 ring-white/10'}`}>
                        {m.label}
                        {m.connected && m.account ? ` · ${m.account}` : ''}
                    </span>
                ))}
            </div>
        </div>
    );
}
