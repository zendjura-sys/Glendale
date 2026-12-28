{{-- Події друзів, стрічки, спільноти чи сім’ї («Соцмережі»): один рядок або список. --}}
@extends('mail.layout', ['title' => $subjectLine, 'preheader' => $lines === [] ? $t($intro) : collect($lines)->map(fn ($l) => trim($l['who'].' '.$l['text']))->implode(' · ')])

@section('content')
    @if ($lines === [])
        <p style="margin:0;font-size:17px;line-height:1.55;">{{ $t($intro) }}</p>
    @else
        <h1 class="gc-title" style="margin:0 0 8px;font-size:24px;line-height:1.25;font-weight:700;">{{ $t($intro) }}</h1>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
            @foreach ($lines as $line)
                <tr>
                    <td class="gc-rule" style="padding:14px 0;{{ $loop->first ? '' : 'border-top:1px solid #E2E7F0;' }}">
                        <a href="{{ $line['url'] }}" class="gc-text" style="display:block;font-size:15px;line-height:1.5;color:#121827;text-decoration:none;">
                            @if ($line['who'] !== '')<b>{{ $line['who'] }}</b> @endif{{ $line['text'] }}
                            @if ($line['excerpt'] !== '')<br><span class="gc-soft" style="font-size:14px;color:#525D74;">{{ $line['excerpt'] }}</span>@endif
                        </a>
                    </td>
                </tr>
            @endforeach
        </table>
        @if ($more > 0)
            <p class="gc-soft" style="margin:4px 0 0;font-size:14px;color:#525D74;">{{ $t('І ще {n}', ['n' => $more]) }}</p>
        @endif
    @endif
    @include('mail.partials.button', ['url' => $actionUrl, 'label' => count($lines) > 1 ? $t('Переглянути всі') : $t('Відкрити')])
@endsection

@section('footer')
    @if ($lines !== [])
        {{ $t('Пишемо не частіше ніж двічі на день і лише про те, чого ви ще не бачили.') }}
    @endif
    @isset($unsubscribeUrl)
        <br><a href="{{ $unsubscribeUrl }}" class="gc-soft" style="color:#525D74;">{{ $t('Не надсилати листи про активність') }}</a>
    @endisset
@endsection
