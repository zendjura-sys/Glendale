import { usePage } from '@inertiajs/react';
import { genderForm } from '@/lib/format';
import { tr } from '@/lib/i18n';

export function TermsConsent() {
    return genderForm(usePage().props.auth.user?.gender, {
        male: tr('Згоден з умовами та правилами використання GameCon.'),
        female: tr('Згодна з умовами та правилами використання GameCon.'),
        neutral: tr('Погоджуюся з умовами та правилами використання GameCon.'),
    });
}
