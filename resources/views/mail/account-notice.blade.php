{{-- Службовий лист акаунта («Оповіщення»): підтвердження пошти, скидання пароля, перевірка пошти. --}}
@extends('mail.layout', ['title' => $t($title ?? config('app.name')), 'preheader' => $t($intro)])

@section('content')
    <h1 class="gc-text gc-title" style="margin:0 0 14px;font-size:26px;line-height:1.25;font-weight:700;color:#121827;">{{ $t($title ?? config('app.name')) }}</h1>
    <p class="gc-text" style="margin:0;font-size:15px;line-height:1.65;color:#121827;">{{ $t($intro) }}</p>
    @isset($actionUrl)
        @include('mail.partials.button', ['url' => $actionUrl, 'label' => $t($actionText ?? 'Відкрити')])
    @endisset
    @isset($outro)
        <p class="gc-soft" style="margin:18px 0 0;font-size:13px;line-height:1.6;color:#525D74;">{{ $t($outro) }}</p>
    @endisset
    @isset($actionUrl)
        <p class="gc-soft gc-rule" style="margin:22px 0 0;padding-top:18px;border-top:1px solid #E2E7F0;font-size:12px;line-height:1.6;color:#525D74;">
            {{ $t('Кнопка не працює? Скопіюйте посилання в браузер:') }}<br>
            <a class="gc-link" href="{{ $actionUrl }}" style="color:#2350DD;word-break:break-all;">{{ $actionUrl }}</a>
        </p>
    @endisset
@endsection

@section('footer')
    {{ $t('Це службовий лист — він приходить, коли ви щось робите з акаунтом. Відповідати на нього не потрібно.') }}
@endsection
