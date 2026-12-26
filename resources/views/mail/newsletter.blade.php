{{-- Новини GameCon (№284): розсилка з адмінки тим, хто погодився на листи з новинами. --}}
@extends('mail.layout', ['title' => $headline, 'preheader' => \Illuminate\Support\Str::limit($text, 120)])

@section('content')
    <p class="gc-soft" style="margin:0 0 6px;font-size:13px;color:#525D74;">{{ $t('Новини {site}', ['site' => config('app.name')]) }}</p>
    <h1 class="gc-text" style="margin:0 0 10px;font-size:22px;line-height:1.3;font-weight:700;color:#121827;">{{ $headline }}</h1>
    <p class="gc-text" style="margin:0;font-size:16px;line-height:1.6;color:#121827;white-space:pre-line;">{{ $text }}</p>
    @include('mail.partials.button', ['url' => $actionUrl, 'label' => $t('Докладніше')])
@endsection

@section('footer')
    {{ $t('Ви отримали цей лист, бо погодилися на новини {site} у налаштуваннях.', ['site' => config('app.name')]) }}
    <br><a class="gc-soft" href="{{ $unsubscribeUrl }}" style="color:#525D74;">{{ $t('Відписатися від новин') }}</a>
@endsection
