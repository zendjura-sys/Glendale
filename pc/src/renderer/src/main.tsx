import { LazyMotion, MotionConfig, domAnimation } from 'motion/react';
import { type ReactNode, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { AskHost } from '@/components/kit';
import { startPower, useSaving } from './lib/power';
import { startTheme } from './lib/theme';
import './styles/app.css';

startTheme();
startPower();

/** Плавні появи: як просить система, а без зарядки — без зсувів. */
function Motion({ children }: { children: ReactNode }) {
    return <MotionConfig reducedMotion={useSaving() ? 'always' : 'user'}>{children}</MotionConfig>;
}

// Анти-браузерні правила: без стандартного контекстного меню й перетягування картинок.
window.addEventListener('contextmenu', (e) => {
    const target = e.target as HTMLElement;
    if (!target.closest('input, textarea, [data-selectable]')) e.preventDefault();
});
window.addEventListener('dragstart', (e) => {
    if ((e.target as HTMLElement).tagName === 'IMG') e.preventDefault();
});

createRoot(document.getElementById('root')!).render(
    <StrictMode>
        <LazyMotion features={domAnimation}>
            <Motion>
                <App />
                <AskHost />
            </Motion>
        </LazyMotion>
    </StrictMode>,
);
