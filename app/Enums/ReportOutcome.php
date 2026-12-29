<?php

namespace App\Enums;

/** Чим закінчилася спроба вирішити скаргу. */
enum ReportOutcome: string
{
    case Done = 'done';

    /** Скаргу вже розглянув хтось інший (або вона зникла). */
    case Already = 'already';

    /** Безпека дітей: масово відхиляти не можна, лише вручну. */
    case Protected = 'protected';
}
