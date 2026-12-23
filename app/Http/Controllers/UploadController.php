<?php

namespace App\Http\Controllers;

use App\Services\Uploads\ResumableUploads;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Великі файли частинами: почати, спитати, де зупинились, надіслати частину. */
class UploadController extends Controller
{
    public function __construct(private readonly ResumableUploads $uploads) {}

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate(['name' => ['required', 'string', 'max:255'], 'size' => ['required', 'integer', 'min:1']]);

        return response()->json($this->uploads->start($request->user(), $data['name'], (int) $data['size']), 201);
    }

    public function show(Request $request, string $upload): JsonResponse
    {
        $received = $this->uploads->received($request->user(), $upload);
        abort_if($received === null, 404, 'Завантаження не знайдено.');

        return response()->json(['id' => $upload, 'received' => $received, 'chunk' => ResumableUploads::CHUNK]);
    }

    public function append(Request $request, string $upload): JsonResponse
    {
        $result = $this->uploads->append($request->user(), $upload, (int) $request->header('Upload-Offset', '-1'), $request->getContent(true));
        abort_if($result === null, 404, 'Завантаження не знайдено.');

        return response()->json(['received' => $result['received']], $result['accepted'] ? 200 : 409);
    }

    public function destroy(Request $request, string $upload): JsonResponse
    {
        $this->uploads->forget($request->user(), $upload);

        return response()->json(['ok' => true]);
    }
}
