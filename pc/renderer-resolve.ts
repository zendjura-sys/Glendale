import { resolve } from 'node:path';

export const rendererResolve = {
    dedupe: ['react', 'react-dom', 'lucide-react', 'motion'],
    alias: {
        '@/components/icons/animated': resolve('../resources/js/components/icons/animated'),
        '@/components/gc/module-icon': resolve('../resources/js/components/gc/module-icon.tsx'),
        '@': resolve('src/renderer/src'),
    },
};
