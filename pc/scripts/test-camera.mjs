import { execFile } from 'node:child_process';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { configureCamera } from '../src/main/camera-registry.ts';

const require = createRequire(import.meta.url);
const core = require('../native/index.js');
const dll = resolve('native/GameConCamera.dll');
try {
    configureCamera(dll);
    core.cameraStart(dll);
    const frame = Buffer.alloc(1280 * 720 * 4);
    frame.fill(Buffer.from([21, 87, 163, 255]));
    core.cameraFrame(frame);
    const timer = setInterval(() => core.cameraFrame(frame), 33);
    const result = await promisify(execFile)(require('ffmpeg-static'), ['-v', 'error', '-f', 'dshow', '-i', 'video=GameCon LiveCast',
        '-frames:v', '1', '-pix_fmt', 'bgr24', '-f', 'rawvideo', 'pipe:1'], { timeout: 15000, encoding: 'buffer', maxBuffer: 4000000 }).finally(() => clearInterval(timer));
    assert.equal(result.stdout.length, 1280 * 720 * 3);
    assert.deepEqual([...result.stdout.subarray(0, 3)], [163, 87, 21]);
} finally {
    core.cameraStop();
    configureCamera(null);
}
