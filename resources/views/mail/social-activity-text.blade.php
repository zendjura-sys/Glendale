{!! $t($intro) !!}
@foreach ($lines as $line)

• {!! trim($line['who'].' '.$line['text']) !!}{!! $line['excerpt'] !== '' ? ': '.$line['excerpt'] : '' !!}
  {!! $line['url'] !!}
@endforeach
@if ($more > 0)

{!! $t('І ще {n}', ['n' => $more]) !!}
@endif

{!! $t('Відкрити') !!}: {!! $actionUrl !!}
@isset($unsubscribeUrl)

{!! $t('Не надсилати листи про активність') !!}: {!! $unsubscribeUrl !!}
@endisset
