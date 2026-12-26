import { ArrowLeft } from 'lucide-react';
import { Component, type ReactNode } from 'react';
import { Button } from '@/components/kit';

/** Збій однієї сторінки лишається на ній: шапка, рейка й дзвінок працюють далі. */
export class PageGuard extends Component<{ children: ReactNode; onBack: () => void }, { failed: boolean }> {
    state = { failed: false };

    static getDerivedStateFromError(): { failed: boolean } {
        return { failed: true };
    }

    render(): ReactNode {
        if (!this.state.failed) return this.props.children;
        return (
            <div role="alert" className="grid h-60 place-items-center text-center">
                <div className="flex flex-col items-center gap-4">
                    <p className="max-w-md text-sm text-ink/70">Сторінка не відкрилася. Спробуйте ще раз або поверніться назад.</p>
                    <div className="flex gap-2">
                        <Button tone="primary" onClick={() => this.setState({ failed: false })}>
                            Спробувати ще раз
                        </Button>
                        <Button onClick={this.props.onBack}>
                            <ArrowLeft size={15} /> Назад
                        </Button>
                    </div>
                </div>
            </div>
        );
    }
}
