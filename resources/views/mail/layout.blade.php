{{--
    Лист GameCon у стилі «Лінії»: світлий аркуш, шість ліній зверху, одна синя кнопка; темна тема — за налаштуванням пошти.
    Лише таблиці та вбудовані стилі: так лист однаково виглядає в Gmail, Outlook і на телефоні.
--}}
@php($font = "'Segoe UI',Roboto,'Helvetica Neue',Helvetica,Arial,sans-serif")
<!DOCTYPE html>
<html lang="{{ str_replace('_', '-', app()->getLocale()) }}" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>{{ $title ?? config('app.name') }}</title>
<style>
    :root { color-scheme: light dark; supported-color-schemes: light dark; }
    @media (max-width: 600px) {
        .gc-card { padding: 24px 20px !important; }
        .gc-title { font-size: 22px !important; }
        .gc-btn, .gc-btn a { display: block !important; width: auto !important; text-align: center !important; }
    }
    @media (prefers-color-scheme: dark) {
        .gc-page { background-color: #0D121C !important; }
        .gc-card, .gc-box { background-color: #161C29 !important; }
        .gc-text { color: #F1F4FA !important; }
        .gc-soft { color: #A6B0C6 !important; }
        .gc-rule { border-color: #2A3347 !important; }
        .gc-link { color: #9DB7FF !important; }
        .gc-good { color: #4FCE8C !important; }
        .gc-bad { color: #FF9AA8 !important; }
    }
</style>
</head>
<body class="gc-page" style="margin:0;padding:0;background-color:#EEF1F7;-webkit-text-size-adjust:100%;">
@isset($preheader)
<div style="display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;">{{ $preheader }}{!! str_repeat('&#8199;&#65279;&#847; ', 40) !!}</div>
@endisset
<table role="presentation" class="gc-page" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#EEF1F7;">
<tr>
<td align="center" style="padding:28px 12px 36px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;">
        <tr>
            <td align="left" style="padding:0 4px 16px;">
                <a href="{{ config('app.url') }}" style="text-decoration:none;">
                    <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
                        <td style="vertical-align:middle;">
                            <img src="{{ \App\Support\Mail\MailBrand::src() }}" width="36" height="36" alt="" style="display:block;border:0;width:36px;height:36px;">
                        </td>
                        <td class="gc-text" style="vertical-align:middle;padding-left:10px;font-family:{!! $font !!};font-size:19px;font-weight:700;color:#121827;">{{ config('app.name') }}</td>
                    </tr></table>
                </a>
            </td>
        </tr>
        <tr>
            <td style="border-radius:20px 20px 0 0;overflow:hidden;font-size:0;line-height:0;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-radius:20px 20px 0 0;overflow:hidden;"><tr>
                    @foreach (['#2350DD', '#0A7280', '#BD4218', '#0F7546', '#AD2674', '#855A00'] as $line)
                        <td width="16.6%" height="5" bgcolor="{{ $line }}" style="height:5px;font-size:0;line-height:0;background-color:{{ $line }};">&nbsp;</td>
                    @endforeach
                </tr></table>
            </td>
        </tr>
        <tr>
            <td class="gc-card gc-text" style="background-color:#FFFFFF;border-radius:0 0 20px 20px;padding:30px 32px 32px;font-family:{!! $font !!};color:#121827;">
                @yield('content')
            </td>
        </tr>
        <tr>
            <td class="gc-soft" style="padding:20px 8px 0;font-family:{!! $font !!};font-size:12px;line-height:1.6;color:#525D74;text-align:center;">
                @yield('footer')
                <div style="margin-top:8px;">© {{ date('Y') }} {{ config('app.name') }}</div>
            </td>
        </tr>
    </table>
</td>
</tr>
</table>
</body>
</html>
