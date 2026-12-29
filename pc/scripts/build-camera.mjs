import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

function prepare(root) {
    // Clear the inactive placeholder so consumers cannot keep showing a private scene.
    const stream = join(root, 'src/softcamcore/DShowSoftcam.cpp');
    const code = readFileSync(stream, 'utf8').replace('pData[i] /= 4;', 'pData[i] = 0;');
    if (!code.includes('pData[i] = 0;')) throw new Error('Unexpected placeholder');
    writeFileSync(stream, code);
    const filter = join(root, 'src/softcam/softcam.cpp');
    const frame = join(root, 'src/softcamcore/FrameBuffer.cpp');
    for (const file of [filter, frame]) {
        let source = readFileSync(file, 'utf8').replaceAll('DirectShow Softcam', 'GameCon LiveCast');
        if (file === filter) {
            source = source.replace('AEF3B972-5FA5-4647-9571-358EB472BC9E', '7E5A3620-A91E-4671-A3D0-15AD9C18BD75')
                .replace(/0xaef3b972,.*0x9e/, '0x7e5a3620, 0xa91e, 0x4671, 0xa3, 0xd0, 0x15, 0xad, 0x9c, 0x18, 0xbd, 0x75');
            if (!source.includes('0x7e5a3620')) throw new Error('Unexpected filter GUID');
        }
        if (!source.includes('GameCon LiveCast')) throw new Error('Unexpected camera source');
        writeFileSync(file, source);
    }
}

if (process.platform === 'win32') {
    const cwd = mkdtempSync(join(tmpdir(), 'gamecon-camera-'));
    try {
        execFileSync('git', ['clone', '--depth', '1', '--branch', 'v1.8.1', 'https://github.com/tshino/softcam.git', '.'], { cwd });
        const revision = execFileSync('git', ['rev-parse', 'HEAD'], { cwd, encoding: 'utf8' }).trim();
        if (revision !== 'afb424c2415b04da627fa1a7b4706575c2ba3010') throw new Error('Unexpected Softcam revision');
        prepare(cwd);
        execFileSync('msbuild', ['softcam.sln', '/t:softcam', '/p:Configuration=Release', '/p:Platform=x64',
            '/p:PostBuildEventUseInBuild=false'], { cwd, stdio: 'inherit' });
        copyFileSync(join(cwd, 'x64/Release/softcam.dll'), 'native/GameConCamera.dll');
    } finally {
        rmSync(cwd, { recursive: true, force: true });
    }
}
