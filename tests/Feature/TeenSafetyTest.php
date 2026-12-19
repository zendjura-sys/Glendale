<?php

namespace Tests\Feature;

use App\Models\Photo;
use App\Models\PhotoAlbum;
use App\Models\User;
use App\Services\ParentalControl;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Validation\ValidationException;
use Tests\TestCase;

/** Група 13: безпечний режим — батьківський PIN, без платежів, фото 18+ приховані. */
class TeenSafetyTest extends TestCase
{
    use RefreshDatabase;

    public function test_parent_pin_guards_loosening_safe_mode(): void
    {
        $parent = User::factory()->create(['username' => 'dad', 'birthday' => now()->subYears(40)]);
        // Дорослий, що сам увімкнув безпечний режим для дитини (дата народження не задана).
        $teen = User::factory()->create(['username' => 'kid2']);
        $teen->mergePref(['teen_mode' => true]);

        $link = $this->actingAs($parent)->postJson('/settings/parental', ['username' => 'kid2'])->assertOk()->json('children.0.id');
        $this->actingAs($teen)->postJson("/settings/parental/{$link}/accept")->assertOk();

        $this->actingAs($parent)->putJson("/settings/parental/{$link}/pin", ['pin' => '12a4'])->assertStatus(422);
        $this->actingAs($parent)->putJson("/settings/parental/{$link}/pin", ['pin' => '4321'])->assertOk()
            ->assertJsonPath('children.0.rules.has_pin', true)
            ->assertJsonMissingPath('children.0.rules.pin');
        $this->actingAs($teen)->getJson('/settings/parental')->assertJsonPath('pin_protected', true);

        // Без PIN підліток не від’єднає батьків і не вимкне режим.
        $this->actingAs($teen)->deleteJson("/settings/parental/{$link}")->assertStatus(422)->assertJsonValidationErrors('parent_pin');
        $this->actingAs($teen)->deleteJson("/settings/parental/{$link}", ['parent_pin' => '0000'])->assertStatus(422);
        try {
            $teen->fresh()?->mergePref(['teen_mode' => false]);
            $this->fail('PIN не перевірено');
        } catch (ValidationException) {
            $this->assertTrue((bool) $teen->fresh()?->pref('teen_mode'));
        }
        $this->actingAs($teen)->deleteJson("/settings/parental/{$link}", ['parent_pin' => '4321'])->assertOk()->assertJsonPath('parents', []);
    }

    public function test_teen_birthday_change_needs_pin(): void
    {
        $parent = User::factory()->create(['username' => 'mom3', 'birthday' => now()->subYears(40)]);
        $teen = User::factory()->create(['username' => 'kid3', 'birthday' => now()->subYears(14)]);
        $link = $this->actingAs($parent)->postJson('/settings/parental', ['username' => 'kid3'])->json('children.0.id');
        $this->actingAs($teen)->postJson("/settings/parental/{$link}/accept")->assertOk();
        app(ParentalControl::class)->setPin($parent, (int) $link, '2468');

        $this->expectException(ValidationException::class);
        $teen->forceFill(['birthday' => now()->subYears(25)])->save();
    }

    public function test_teen_cannot_pay_and_sensitive_photos_are_hidden(): void
    {
        $teen = User::factory()->create(['birthday' => now()->subYears(15)]);
        $author = User::factory()->create(['birthday' => now()->subYears(30)]);
        $this->actingAs($teen)->postJson('/author-subscriptions', ['tier_id' => 1])->assertStatus(403);

        $album = new PhotoAlbum(['title' => 'A', 'privacy' => 'everyone']);
        $album->owner()->associate($author);
        $album->save();
        $photo = new Photo(['path' => 'photos/x.jpg', 'is_sensitive' => true]);
        $photo->forceFill(['user_id' => $author->id, 'album_id' => $album->id])->save();

        $this->actingAs($teen);
        $this->assertStringContainsString('hidden-18.png', (string) $photo->fresh()?->url);
        $this->actingAs($author);
        $this->assertStringContainsString('photos/x.jpg', (string) $photo->fresh()?->url);
    }
}
