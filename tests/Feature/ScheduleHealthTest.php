<?php

namespace Tests\Feature;

use Illuminate\Console\Scheduling\Event;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ScheduleHealthTest extends TestCase
{
    use RefreshDatabase;

    /** «Нема чого робити» — не збій: інакше журнал помилок щохвилини отримує новий запис. */
    public function test_idle_every_minute_callbacks_do_not_fail(): void
    {
        $names = ['site-update:planned', 'site-update:announce', 'livecast:abandoned', 'games:nights-remind', 'cinema:movie-nights', 'events:live'];
        $events = collect(app(Schedule::class)->events())->filter(fn (Event $event): bool => in_array($event->description, $names, true));

        $this->assertCount(count($names), $events);
        foreach ($events as $event) {
            $event->run($this->app);
            $this->assertSame(0, $event->exitCode, (string) $event->description);
        }
    }
}
