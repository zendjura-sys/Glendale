<?php

namespace App\Services\Moderation;

use App\Models\Comment;
use App\Models\Community;
use App\Models\CommunityFile;
use App\Models\Moment;
use App\Models\Movie;
use App\Models\Photo;
use App\Models\Post;
use App\Models\TacticBoard;
use App\Models\User;
use App\Models\UserReport;
use App\Models\VoiceSound;
use App\Services\Communities\CommunityFiles;
use App\Services\CommunityService;
use App\Services\FriendshipService;
use App\Services\Moments\MomentFiles;
use App\Services\Party\RoomBoards;
use App\Services\Party\Tactics;
use App\Services\PhotoService;
use App\Services\Voice\JoinSounds;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

/** На що можна поскаржитися: знайти, перевірити, що скаржник це бачить, показати модератору й прибрати. */
class ReportSubjects
{
    /** @var array<string, class-string<Model>> */
    private const MODELS = [
        'post' => Post::class,
        'comment' => Comment::class,
        'photo' => Photo::class,
        'moment' => Moment::class,
        'community' => Community::class,
        'community_file' => CommunityFile::class,
        'voice_sound' => VoiceSound::class,
        'tactic_board' => TacticBoard::class,
    ];

    /** Назва для людини: «Скарга на …». */
    public const LABELS = [
        'user' => 'людину',
        'post' => 'запис',
        'comment' => 'коментар',
        'photo' => 'фото',
        'moment' => 'кліп',
        'community' => 'спільноту',
        'community_file' => 'файл',
        'voice_sound' => 'звук входу',
        'tactic_board' => 'тактичну дошку',
        'message' => 'повідомлення',
    ];

    public function __construct(
        private readonly FriendshipService $friends,
        private readonly PhotoService $photos,
        private readonly CommunityService $communities,
    ) {}

    /** @return list<string> */
    public static function types(): array
    {
        return array_keys(self::MODELS);
    }

    /**
     * Автор вмісту й уривок. 404 — якщо вмісту немає або скаржник його не бачить.
     *
     * @return array{User, string}
     */
    public function resolve(string $type, int $id, User $viewer): array
    {
        $subject = $this->find($type, $id);
        abort_unless($subject !== null && $this->visible($subject, $viewer), 404);
        $owner = $this->owner($subject);
        abort_unless($owner instanceof User, 404);

        return [$owner, $this->excerpt($subject)];
    }

    /** Чи є ще вміст і де його подивитися. */
    public function url(string $type, int $id): ?string
    {
        $subject = $this->find($type, $id);

        return match (true) {
            $subject instanceof Post => '/posts/'.$subject->id,
            $subject instanceof Photo => route('albums.show', ['album' => $subject->album_id, 'photo' => $subject->id], absolute: false),
            $subject instanceof Moment => '/moments?m='.$subject->id,
            $subject instanceof Community => '/c/'.$subject->slug,
            $subject instanceof CommunityFile => $subject->community === null ? null : '/c/'.$subject->community->slug.'/files?q='.rawurlencode($subject->title),
            $subject instanceof VoiceSound => Storage::disk('public')->url($subject->path),
            // Саму дошку видно лише в розмові; модератору — її тло.
            $subject instanceof TacticBoard => '/party/boards/'.$subject->id.'/image',
            $subject instanceof Comment => match (true) {
                $subject->post_id !== null => '/posts/'.$subject->post_id,
                $subject->photo instanceof Photo => route('albums.show', ['album' => $subject->photo->album_id, 'photo' => $subject->photo_id], absolute: false),
                $subject->movie instanceof Movie => '/cinema/'.$subject->movie->slug,
                default => null,
            },
            default => null,
        };
    }

    /** Спільноту модератор закриває окремо: одна скарга не має стирати цілу групу. */
    public static function removable(string $type): bool
    {
        return in_array($type, ['post', 'comment', 'photo', 'moment', 'voice_sound', 'tactic_board', 'community_file'], true);
    }

    public function remove(string $type, int $id): bool
    {
        $subject = self::removable($type) ? $this->find($type, $id) : null;
        if ($subject === null) {
            return false;
        }
        if ($subject instanceof Photo) {
            $this->photos->delete($subject);
        } elseif ($subject instanceof Moment) {
            app(MomentFiles::class)->delete($subject);
            $subject->delete();
        } elseif ($subject instanceof VoiceSound) {
            app(JoinSounds::class)->delete($subject);
        } elseif ($subject instanceof TacticBoard) {
            app(RoomBoards::class)->delete($subject);
        } elseif ($subject instanceof Comment) {
            DB::transaction(function () use ($subject) {
                $subject->delete();
                ($subject->post ?? $subject->photo ?? $subject->movie)?->decrement('comments_count');
            });
        } else {
            $subject->delete();
        }

        return true;
    }

    private function find(string $type, int $id): ?Model
    {
        $model = self::MODELS[$type] ?? null;

        return $model === null ? null : $model::query()->find($id);
    }

    private function owner(Model $subject): ?User
    {
        return match (true) {
            $subject instanceof Post => $subject->author,
            $subject instanceof Community => $subject->owner,
            $subject instanceof VoiceSound => User::query()->find($subject->user_id),
            $subject instanceof Comment, $subject instanceof Photo, $subject instanceof Moment, $subject instanceof TacticBoard, $subject instanceof CommunityFile => $subject->user,
            default => null,
        };
    }

    private function visible(Model $subject, User $viewer): bool
    {
        return match (true) {
            $subject instanceof Post => $this->postVisible($subject, $viewer),
            $subject instanceof Photo => $this->photos->canView($subject->album, $viewer),
            $subject instanceof Moment => Moment::query()->whereKey($subject->id)->visibleTo($viewer)->exists(),
            $subject instanceof Community => $this->communities->canView($subject, $viewer),
            $subject instanceof CommunityFile => app(CommunityFiles::class)->downloads($subject, $viewer),
            // Скаржаться лише на звук входу: набір групи прибирає її керівник.
            $subject instanceof VoiceSound => $subject->owner_type === JoinSounds::OWNER,
            $subject instanceof TacticBoard => app(Tactics::class)->canEdit($subject, $viewer),
            $subject instanceof Comment => match (true) {
                $subject->post instanceof Post => $this->postVisible($subject->post, $viewer),
                $subject->photo instanceof Photo => $this->photos->canView($subject->photo->album, $viewer),
                default => $subject->movie instanceof Movie && $subject->movie->is_published,
            },
            default => false,
        };
    }

    private function postVisible(Post $post, User $viewer): bool
    {
        return Post::query()->whereKey($post->id)->visibleTo($viewer, $this->friends->friendIds($viewer))->exists();
    }

    private function excerpt(Model $subject): string
    {
        $text = match (true) {
            $subject instanceof Post, $subject instanceof Comment => $subject->body,
            $subject instanceof Photo => $subject->caption,
            $subject instanceof Moment, $subject instanceof TacticBoard => $subject->title,
            $subject instanceof CommunityFile => $subject->title.' · '.$subject->name,
            $subject instanceof Community, $subject instanceof VoiceSound => $subject->name,
            default => '',
        };

        return Str::limit(trim((string) $text), 280);
    }

    /**
     * Різний вміст із відкритих скарг на людину — для картки модератора.
     *
     * @param  iterable<UserReport>  $reports
     * @return list<array{type: string, label: string, id: int, excerpt: string|null, url: string|null, removable: bool}>
     */
    public function cards(iterable $reports): array
    {
        $cards = [];
        foreach ($reports as $report) {
            $key = $report->subject_type.':'.$report->subject_id;
            if ($report->subject_type === 'user' || isset($cards[$key]) || count($cards) >= 10) {
                continue;
            }
            $url = $this->url($report->subject_type, $report->subject_id);
            $cards[$key] = [
                'type' => $report->subject_type,
                'label' => self::LABELS[$report->subject_type] ?? $report->subject_type,
                'id' => $report->subject_id,
                'excerpt' => $report->excerpt,
                'url' => $url,
                'removable' => $url !== null && self::removable($report->subject_type),
            ];
        }

        return array_values($cards);
    }
}
