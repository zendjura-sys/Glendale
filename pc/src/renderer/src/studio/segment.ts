import { ImageSegmenter } from '@mediapipe/tasks-vision';
import wasmLoaderPath from '@mediapipe/tasks-vision/vision_wasm_internal.js?url';
import wasmBinaryPath from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url';
import modelPath from './assets/selfie_segmenter.tflite?url';

/**
 * ШІ-фон камери без зеленого екрана: модель MediaPipe Selfie Segmenter (Apache 2.0) працює локально,
 * на відеокарті, якщо можна. Маска людини — маленьке полотно з прозорістю (згладжується при масштабуванні).
 */
let segmenter: Promise<ImageSegmenter | null> | null = null;
let ready: ImageSegmenter | null = null;

function load(): void {
    segmenter ??= ImageSegmenter.createFromOptions(
        { wasmLoaderPath, wasmBinaryPath },
        { baseOptions: { modelAssetPath: modelPath, delegate: 'GPU' }, runningMode: 'IMAGE', outputConfidenceMasks: true, outputCategoryMask: false },
    )
        .then((s) => (ready = s))
        .catch(() => null);
}

const INPUT_W = 256;

/** Оновлює маску людини на mask (за кадром src); false — модель ще вантажиться або недоступна. */
export function personMask(src: HTMLCanvasElement, mask: HTMLCanvasElement, input: HTMLCanvasElement): boolean {
    if (!ready) {
        load();
        return false;
    }
    const w = INPUT_W;
    const h = Math.max(1, Math.round((src.height / Math.max(1, src.width)) * w));
    if (input.width !== w) input.width = w;
    if (input.height !== h) input.height = h;
    const ictx = input.getContext('2d');
    if (!ictx) return false;
    ictx.drawImage(src, 0, 0, w, h);
    let ok = false;
    ready.segment(input, (res) => {
        const m = res.confidenceMasks?.[0];
        if (!m) return;
        const conf = m.getAsFloat32Array();
        if (mask.width !== m.width) mask.width = m.width;
        if (mask.height !== m.height) mask.height = m.height;
        const mctx = mask.getContext('2d');
        if (!mctx) return;
        const img = mctx.createImageData(m.width, m.height);
        for (let i = 0; i < conf.length; i++) {
            // М’який край: до 0.3 — фон, від 0.7 — людина.
            const a = Math.min(1, Math.max(0, (conf[i] - 0.3) / 0.4));
            img.data[i * 4 + 3] = a * 255;
        }
        mctx.putImageData(img, 0, 0);
        ok = true;
    });
    return ok;
}
