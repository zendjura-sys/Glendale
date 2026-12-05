import { Check, Copy } from 'lucide-react';
import { useState } from 'react';
import { useMe } from '@/lib/me';

export type GcIdSummary = {
    id: string;
    username: string;
    email: string;
    email_verified: boolean;
    two_factor: boolean;
    methods: { provider: string; label: string; connected: boolean; account: string | null }[];
    apps: string[];
};

/** Лого GC ID без зайвого тексту: градієнтне «GC», «ID» і значок «GC + відбиток» — як на сайті й у застосунку. */
export function GcIdLogo({ size = 28, className = '' }: { size?: number; className?: string }) {
    return (
        <span role="img" aria-label="GC ID" className={`relative inline-block leading-none font-extrabold tracking-[-0.04em] select-none ${className}`} style={{ fontSize: size, paddingTop: size * 0.32, paddingRight: size * 0.5 }}>
            <span className="bg-[linear-gradient(135deg,#3b82f6_0%,#4f63e8_55%,#6366f1_100%)] bg-clip-text text-transparent">GC</span>
            <span className="ml-[0.18em]">ID</span>
            <svg viewBox="0 0 30 18" aria-hidden className="absolute top-0 right-0 text-[#6b8afd]" style={{ width: size * 0.7 }}>
                <rect x="0.75" y="0.75" width="28.5" height="16.5" rx="4" fill="none" stroke="currentColor" strokeOpacity="0.55" strokeWidth="1.2" />
                <text x="4" y="11.6" fontSize="7" fontWeight="700" fill="currentColor" fillOpacity="0.8">
                    GC
                </text>
                <g fill="none" stroke="currentColor" strokeWidth="1" strokeLinecap="round" strokeOpacity="0.75">
                    <path d="M18.5 13.5c-.6-1-.8-2.1-.8-3.2a3 3 0 0 1 6 0" />
                    <path d="M20.6 14c-.4-.9-.6-1.9-.6-3a1.3 1.3 0 0 1 2.6 0c0 1 .3 2 .8 2.8" />
                    <path d="M16.6 12.4c-.3-.7-.4-1.4-.4-2.2a4.8 4.8 0 0 1 8.9-2.5" />
                </g>
            </svg>
        </span>
    );
}

/** GC ID у налаштуваннях: номер, способи входу й застосунки — той самий акаунт, що на сайті. */
export function GcIdCard() {
    const { me } = useMe();
    const [copied, setCopied] = useState(false);
    const gcid = (me as unknown as { gcid?: GcIdSummary } | null)?.gcid;
    if (!gcid) return null;
    return (
        <div className="rounded-2xl bg-white/[0.04] p-4 ring-1 ring-white/10">
            <div className="flex items-center">
                <GcIdLogo size={24} className="flex-1 text-white" />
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
