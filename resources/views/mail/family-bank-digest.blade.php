{{-- Тижнева зведення особистого рахунку в банку сім’ї. --}}
@php($money = fn (int $minor) => \App\Services\Families\PersonalBankDigest::money($minor))
@extends('mail.layout', ['title' => $t('Ваш рахунок у сім’ї за тиждень'), 'preheader' => $t('Залишок і операції за {period}', ['period' => $period])])

@section('content')
    <p class="gc-soft" style="margin:0 0 6px;font-size:13px;color:#525D74;">{{ $t('Банк сім’ї') }} · {{ $period }}</p>
    @foreach ($accounts as $account)
        <div class="gc-box" style="margin:18px 0 0;padding:16px 18px;border-radius:14px;background-color:#F5F7FB;">
            <p class="gc-text" style="margin:0;font-size:16px;font-weight:700;color:#121827;">{{ $account['family'] }}</p>
            <p class="gc-soft" style="margin:2px 0 12px;font-size:13px;color:#525D74;">{{ $account['member'] }}</p>
            <p class="gc-soft" style="margin:0;font-size:13px;color:#525D74;">{{ $t('Залишок на рахунку') }}</p>
            <p class="gc-text" style="margin:2px 0 10px;font-size:24px;font-weight:800;color:#121827;">{{ $money($account['balance']) }}</p>
            <p class="gc-text" style="margin:0 0 10px;font-size:13px;color:#121827;">
                {{ $t('Надійшло:') }} <b class="gc-good" style="color:#0F7546;">+{{ $money($account['income']) }}</b> ·
                {{ $t('Списано:') }} <b class="gc-bad" style="color:#B3261E;">−{{ $money($account['spent']) }}</b>
            </p>
            @if ($account['operations'] === [])
                <p class="gc-soft" style="margin:0;font-size:13px;color:#525D74;">{{ $t('Операцій цього тижня не було.') }}</p>
            @else
                <table class="gc-text" role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="font-size:13px;color:#121827;">
                    @foreach ($account['operations'] as $op)
                        <tr>
                            <td class="gc-soft gc-rule" style="padding:6px 0;border-top:1px solid #E2E7F0;color:#525D74;white-space:nowrap;">{{ $op['date'] }}</td>
                            <td class="gc-rule" style="padding:6px 8px;border-top:1px solid #E2E7F0;">{{ $op['label'] }}@if ($op['comment'])<br><span class="gc-soft" style="color:#525D74;">{{ $op['comment'] }}</span>@endif</td>
                            <td class="gc-rule {{ $op['amount'] < 0 ? 'gc-bad' : 'gc-good' }}" align="right" style="padding:6px 0;border-top:1px solid #E2E7F0;white-space:nowrap;font-weight:700;color:{{ $op['amount'] < 0 ? '#B3261E' : '#0F7546' }};">{{ $op['amount'] > 0 ? '+' : '' }}{{ $money($op['amount']) }}</td>
                        </tr>
                    @endforeach
                </table>
            @endif
            @include('mail.partials.button', ['url' => url('/f/'.$account['slug'].'/bank'), 'label' => $t('Відкрити банк сім’ї')])
        </div>
    @endforeach
@endsection

@section('footer')
    {{ $t('Ви отримали цей лист, бо перебуваєте в сім’ї на {site}. Зведення приходить щонеділі.', ['site' => config('app.name')]) }}
    @isset($unsubscribeUrl)
        <br><a class="gc-soft" href="{{ $unsubscribeUrl }}" style="color:#525D74;">{{ $t('Не надсилати листи про активність') }}</a>
    @endisset
@endsection
