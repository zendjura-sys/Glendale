<?php

namespace Tests\Feature;

use App\Http\Middleware\OpenFamilySectionInCard;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Tests\TestCase;

class FamilySectionAddressTest extends TestCase
{
    private function pass(string $url, array $headers): Response|\Symfony\Component\HttpFoundation\Response
    {
        $request = Request::create($url);
        $request->headers->add($headers);

        return (new OpenFamilySectionInCard)->handle($request, fn () => new Response('page'));
    }

    public function test_opened_address_leads_to_the_card_and_keeps_filters(): void
    {
        foreach ([['Sec-Fetch-Dest' => 'document'], ['X-Inertia' => 'true']] as $headers) {
            $response = $this->pass('/f/lions/rating?period=week', $headers);
            $this->assertSame(302, $response->getStatusCode());
            $this->assertStringEndsWith('/f/lions?open=rating&period=week', (string) $response->headers->get('Location'));
        }
    }

    public function test_card_request_files_and_other_pages_are_left_alone(): void
    {
        $this->assertSame('page', $this->pass('/f/lions/rating', ['X-Inertia' => 'true', 'X-Inertia-Partial-Component' => 'families/rating'])->getContent());
        $this->assertSame('page', $this->pass('/f/lions/bank/export', ['Sec-Fetch-Dest' => 'document'])->getContent());
        $this->assertSame('page', $this->pass('/f/lions/chat', ['Sec-Fetch-Dest' => 'document'])->getContent());
        $this->assertSame('page', $this->pass('/f/lions/rating', [])->getContent());
    }
}
