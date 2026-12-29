#!/usr/bin/env bash
# Повний набір PHP-тестів у кілька незалежних потоків: composer test:fast [потоків].
# Кожен потік має свою базу в пам'яті й свій TEST_TOKEN — тоді Storage::fake не ділить теки.
set -uo pipefail
cd "$(dirname "$0")/.."
root=$PWD
shards=${1:-$(nproc)}
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

find tests/Unit tests/Feature -name '*Test.php' -printf '%s %p\n' | sort -k1,1nr -k2 | cut -d' ' -f2- > "$tmp/all.txt"

pids=()
for ((i = 0; i < shards; i++)); do
    php -r '
        [, $root, $list, $n, $i] = $argv;
        $xml = new DOMDocument;
        $xml->load("$root/phpunit.xml");
        $doc = $xml->documentElement;
        $doc->setAttribute("bootstrap", "$root/vendor/autoload.php");
        $doc->setAttribute("cacheResult", "false");
        foreach (["testsuites", "source"] as $tag) {
            foreach (iterator_to_array($doc->getElementsByTagName($tag)) as $node) {
                $node->parentNode->removeChild($node);
            }
        }
        $suite = $xml->createElement("testsuite");
        $suite->setAttribute("name", "shard");
        foreach (file($list, FILE_IGNORE_NEW_LINES) as $k => $file) {
            if ($k % $n === (int) $i) {
                $suite->appendChild($xml->createElement("file", "$root/$file"));
            }
        }
        $suites = $xml->createElement("testsuites");
        $suites->appendChild($suite);
        $doc->insertBefore($suites, $doc->firstChild);
        echo $xml->saveXML();
    ' "$root" "$tmp/all.txt" "$shards" "$i" > "$tmp/$i.xml"
    TEST_TOKEN=$((i + 1)) php -d memory_limit=2G vendor/bin/phpunit --configuration="$tmp/$i.xml" --no-coverage > "$tmp/$i.log" 2>&1 &
    pids+=($!)
done

code=0
for i in "${!pids[@]}"; do
    if wait "${pids[$i]}"; then
        echo "потік $((i + 1)): $(tail -n 1 "$tmp/$i.log")"
    else
        code=1
        echo "потік $((i + 1)): ПОМИЛКА"
        cat "$tmp/$i.log"
    fi
done
exit $code
