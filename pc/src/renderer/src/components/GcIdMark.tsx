import logo from '@/assets/gcid/gcid-logo-dark.webp';
import shield from '@/assets/gcid/gcid-shield.webp';

/** Лого GC ID — готовий значок (щит + напис), як на сайті; для темної теми — світлий градієнт. */
export function GcIdLogo({ size = 28, className = '' }: { size?: number; className?: string }) {
    return <img src={logo} alt="GC ID Protect" draggable={false} className={`w-auto shrink-0 select-none ${className}`} style={{ height: size * 1.5 }} />;
}

/** Лише щит GC ID — для тісних місць. */
export function GcIdShield({ size = 28, className = '' }: { size?: number; className?: string }) {
    return <img src={shield} alt="GC ID" draggable={false} className={`w-auto shrink-0 select-none ${className}`} style={{ height: size }} />;
}
