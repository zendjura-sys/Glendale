<?php

namespace App\Http\Controllers;

use App\Models\Community;
use App\Models\CommunityFile;
use App\Models\CommunityLog;
use App\Models\User;
use App\Services\Communities\CommunityFiles;
use App\Services\Moderation\ContentFilter;
use App\Support\Plugins\Plugins;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;

/** Файлообмінник спільноти: список, додавання, завантаження; керівник вмикає доступ і забирає його. */
class CommunityFileController extends Controller
{
    private const PER_PAGE = 30;

    public function __construct(private readonly CommunityFiles $files) {}

    public function index(Request $request, Community $community): Response
    {
        app(Plugins::class)->ensure('community_files');
        $user = $request->user();
        abort_unless($this->files->sees($community, $user), 403, 'Файли цієї спільноти вам не відкрито.');
        $manages = $this->files->manages($community, $user);
        $uploads = $this->files->uploads($community, $user);
        $search = trim((string) $request->string('q'));
        $page = $this->files->listFor($community, $user)->with('user')
            ->when($search !== '', fn (Builder $q) => $q->whereLike('title', '%'.addcslashes(mb_substr($search, 0, 80), '%_\\').'%'))
            ->orderByDesc('updated_at')->orderByDesc('id')->paginate(self::PER_PAGE)->withQueryString();

        return Inertia::render('communities/files', [
            'community' => $community->toCard(),
            'q' => $search,
            'files' => collect($page->items())->map(fn (CommunityFile $file) => $this->card($file, $user, $manages, $uploads))->values()->all(),
            'pages' => ['current' => $page->currentPage(), 'last' => $page->lastPage()],
            'can' => ['manage' => $manages, 'upload' => $uploads],
            'limits' => ['mb' => CommunityFile::MAX_MB, 'types' => CommunityFile::TYPES],
            'access' => $manages ? [
                'on' => $community->files_on,
                'upload' => $community->files_upload,
                'view' => $community->files_view,
                'used' => (int) CommunityFile::query()->where('community_id', $community->id)->sum('size'),
                'total' => CommunityFile::COMMUNITY_MB * 1024 * 1024,
                'blocked' => User::query()->whereIn('id', DB::table('community_file_blocks')->where('community_id', $community->id)->select('user_id'))
                    ->orderBy('name')->limit(200)->get()->map(fn (User $u) => $u->toCard())->values()->all(),
            ] : null,
        ]);
    }

    public function store(Request $request, Community $community): RedirectResponse
    {
        app(Plugins::class)->ensure('community_files');
        abort_unless($this->files->uploads($community, $request->user()), 403, 'Додавати файли тут можуть не всі.');
        $data = $this->validated($request, true);
        $file = CommunityFile::query()->create([
            ...$this->words($data),
            ...$this->files->store($community, $this->upload($request)),
            'community_id' => $community->id,
            'user_id' => $request->user()->id,
        ]);
        CommunityLog::record($community, $request->user(), 'file.add', null, $file->title);
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Файл додано.']);

        return back();
    }

    /** Новий опис або нова версія файлу: посилання й лічильник лишаються. */
    public function update(Request $request, Community $community, CommunityFile $file): RedirectResponse
    {
        $this->ensureEditable($request, $community, $file);
        $data = $this->validated($request, false);
        $old = $file->path;
        $file->fill($this->words($data));
        if ($request->hasFile('file')) {
            $file->fill($this->files->store($community, $this->upload($request), $file));
        }
        $file->save();
        if ($file->path !== $old) {
            Storage::disk(CommunityFile::DISK)->delete($old);
            CommunityLog::record($community, $request->user(), 'file.update', null, $file->title);
        }
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Збережено.']);

        return back();
    }

    public function destroy(Request $request, Community $community, CommunityFile $file): RedirectResponse
    {
        $this->ensureEditable($request, $community, $file);
        $file->delete();
        CommunityLog::record($community, $request->user(), 'file.delete', $file->user, $file->title);

        return back();
    }

    public function download(Request $request, Community $community, CommunityFile $file): StreamedResponse
    {
        app(Plugins::class)->ensure('community_files');
        abort_unless($file->community_id === $community->id, 404);
        abort_unless($this->files->downloads($file, $request->user()), 403, 'Доступ до цього файлу закрито.');
        $disk = Storage::disk(CommunityFile::DISK);
        abort_unless($disk->exists($file->path), 404);
        // Не increment(): він змінив би updated_at, і файл підскочив би в списку як новий.
        CommunityFile::query()->whereKey($file->id)->toBase()->increment('downloads');

        return $disk->download($file->path, $file->name, [
            'Content-Type' => 'application/octet-stream',
            'X-Content-Type-Options' => 'nosniff',
            'Cache-Control' => 'private, no-store',
        ]);
    }

    /** Керівник закриває файл або відкриває знову. */
    public function access(Request $request, Community $community, CommunityFile $file): RedirectResponse
    {
        app(Plugins::class)->ensure('community_files');
        abort_unless($file->community_id === $community->id, 404);
        abort_unless($this->files->manages($community, $request->user()), 403);
        $closed = (bool) $request->validate(['closed' => ['required', 'boolean']])['closed'];
        CommunityFile::query()->whereKey($file->id)->toBase()->update(['is_closed' => $closed]);
        CommunityLog::record($community, $request->user(), $closed ? 'file.close' : 'file.open', $file->user, $file->title);

        return back();
    }

    /** Увімкнути розділ, хто додає й хто завантажує. */
    public function settings(Request $request, Community $community): RedirectResponse
    {
        app(Plugins::class)->ensure('community_files');
        abort_unless($this->files->manages($community, $request->user()), 403);
        $data = $request->validate([
            'on' => ['required', 'boolean'],
            'upload' => ['required', Rule::in([CommunityFile::MANAGERS, CommunityFile::MEMBERS])],
            'view' => ['required', Rule::in([CommunityFile::MEMBERS, CommunityFile::EVERYONE])],
        ]);
        $community->update(['files_on' => (bool) $data['on'], 'files_upload' => $data['upload'], 'files_view' => $data['view']]);
        CommunityLog::record($community, $request->user(), 'file.settings', null, $data['on'] ? 'Увімкнено' : 'Вимкнено');
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Доступ збережено.']);

        return back();
    }

    /** Забрати доступ до файлів в однієї людини або повернути. */
    public function person(Request $request, Community $community): RedirectResponse
    {
        app(Plugins::class)->ensure('community_files');
        abort_unless($this->files->manages($community, $request->user()), 403);
        $data = $request->validate(['username' => ['required', 'string', 'max:64'], 'blocked' => ['required', 'boolean']]);
        $person = User::query()->where('username', ltrim(trim($data['username']), '@'))->first();
        if ($person === null) {
            return back()->withErrors(['username' => 'Такої людини не знайшли.']);
        }
        $row = ['community_id' => $community->id, 'user_id' => $person->id];
        if ($data['blocked']) {
            if ($this->files->manages($community, $person)) {
                return back()->withErrors(['username' => 'Керівники бачать файли завжди. Спершу зніміть роль.']);
            }
            DB::table('community_file_blocks')->insertOrIgnore([...$row, 'created_at' => now()]);
        } else {
            DB::table('community_file_blocks')->where($row)->delete();
        }
        CommunityLog::record($community, $request->user(), $data['blocked'] ? 'file.block' : 'file.unblock', $person);

        return back();
    }

    private function ensureEditable(Request $request, Community $community, CommunityFile $file): void
    {
        app(Plugins::class)->ensure('community_files');
        abort_unless($file->community_id === $community->id, 404);
        abort_unless($this->files->edits($file, $request->user()), 403);
    }

    /** @return array<string, mixed> */
    private function validated(Request $request, bool $required): array
    {
        return $request->validate([
            'title' => ['required', 'string', 'min:2', 'max:120'],
            'description' => ['nullable', 'string', 'max:3000'],
            'version' => ['nullable', 'string', 'max:30'],
            'file' => [$required ? 'required' : 'nullable', 'file', 'min:1', 'max:'.CommunityFile::MAX_MB * 1024, 'extensions:'.implode(',', CommunityFile::TYPES)],
        ], [
            'file.extensions' => 'Такий файл не приймаємо. Можна: '.implode(', ', CommunityFile::TYPES).'.',
            'file.max' => 'Файл більший за '.CommunityFile::MAX_MB.' МБ.',
            'file.min' => 'Файл порожній.',
        ]);
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array{title: string, description: string|null, version: string|null}
     */
    private function words(array $data): array
    {
        $filter = app(ContentFilter::class);
        $trim = fn (mixed $text): ?string => ($text = trim((string) $text)) === '' ? null : $text;

        return [
            'title' => (string) $filter->clean(trim((string) $data['title'])),
            'description' => $filter->clean($trim($data['description'] ?? null)),
            'version' => $trim($data['version'] ?? null),
        ];
    }

    private function upload(Request $request): UploadedFile
    {
        $file = $request->file('file');
        abort_unless($file instanceof UploadedFile, 422);

        return $file;
    }

    /** @return array<string, mixed> */
    private function card(CommunityFile $file, User $viewer, bool $manages, bool $uploads): array
    {
        return [
            'id' => $file->id,
            'title' => $file->title,
            'description' => $file->description,
            'version' => $file->version,
            'name' => $file->name,
            'size' => $file->size,
            'downloads' => $file->downloads,
            'is_closed' => $file->is_closed,
            'author' => $file->user?->toCard(),
            'updated_at' => $file->updated_at->toIso8601String(),
            'can_edit' => $manages || ($uploads && $file->user_id === $viewer->id),
            'can_download' => $manages || ! $file->is_closed,
        ];
    }
}
