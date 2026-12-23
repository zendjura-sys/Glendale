{{--
    Текст сторінки каталогу звичайним HTML для пошуковиків і браузерів без JavaScript: той самий зміст, що бачить гість.
    З JavaScript блок прихований (html.js .seo-static). $text: h1, lead, crumbs, facts, sections (PageSeo).
--}}
<main class="seo-static seo-page">
    @if (count($text['crumbs'] ?? []) > 1)
        <nav aria-label="Шлях">
            @foreach ($text['crumbs'] as [$crumb, $href])
                @if (! $loop->last)<a href="{{ $href }}">{{ $crumb }}</a> / @else<span>{{ $crumb }}</span>@endif
            @endforeach
        </nav>
    @endif
    <h1>{{ $text['h1'] }}</h1>
    @if (! empty($text['lead']))
        <p>{!! nl2br(e($text['lead'])) !!}</p>
    @endif
    @if (! empty($text['facts']))
        <dl>
            @foreach ($text['facts'] as $fact)
                <dt>{{ $fact['label'] }}</dt>
                <dd>{{ $fact['value'] }}</dd>
            @endforeach
        </dl>
    @endif
    {{-- Готовий HTML з наших шаблонів (правові документи): не текст людей. --}}
    @if (! empty($text['html']))
        {!! $text['html'] !!}
    @endif
    @foreach ($text['blocks'] ?? [] as $block)
        @if ($block['type'] === 'h')
            <h2>{{ $block['text'] ?? '' }}</h2>
        @elseif (! empty($block['items']))
            <ul>
                @foreach ($block['items'] as $item)
                    <li>{{ $item }}</li>
                @endforeach
            </ul>
        @elseif (! empty($block['text']))
            <p>{{ $block['text'] }}</p>
        @endif
    @endforeach
    @foreach ($text['sections'] ?? [] as $section)
        <section>
            <h2>{{ $section['title'] }}</h2>
            <ul>
                @foreach ($section['links'] as $link)
                    <li><a href="{{ url($link['href']) }}">{{ $link['title'] }}</a>@if (! empty($link['text'])) ({{ $link['text'] }})@endif</li>
                @endforeach
            </ul>
        </section>
    @endforeach
    <p><a href="{{ url('/register') }}">Створити акаунт</a> · <a href="{{ url('/login') }}">Увійти</a></p>
</main>
