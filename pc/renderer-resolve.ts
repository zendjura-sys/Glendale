import { resolve } from 'node:path';

export const rendererResolve = {
    dedupe: ['react', 'react-dom', 'lucide-react', 'motion'],
    alias: {
        '@/components/icons/animated': resolve('../resources/js/components/icons/animated'),
        '@/components/gc/subscription-mark': resolve('../resources/js/components/gc/subscription-mark.tsx'),
        '@/components/gc/module-icon': resolve('../resources/js/components/gc/module-icon.tsx'),
        '@/lib/connection-check': resolve('../resources/js/lib/connection-check.ts'),
        '@/lib/sound-check': resolve('../resources/js/lib/sound-check.ts'),
        '@/lib/talking-muted': resolve('../resources/js/lib/talking-muted.ts'),
        '@/hooks/use-voice-recorder': resolve('../resources/js/hooks/use-voice-recorder.ts'),
        '@/lib/sounds': resolve('../resources/js/lib/sounds.ts'),
        '@/lib/time-poll': resolve('../resources/js/lib/time-poll.ts'),
        '@/lib/call-plan': resolve('../resources/js/lib/call-plan.ts'),
        '@/lib/slideshow': resolve('../resources/js/lib/slideshow.ts'),
        '@/lib/screen-draw': resolve('../resources/js/lib/screen-draw.ts'),
        '@/lib/rally': resolve('../resources/js/lib/rally.ts'),
        '@': resolve('src/renderer/src'),
    },
};
