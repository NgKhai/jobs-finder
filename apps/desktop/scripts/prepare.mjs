import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
if (process.platform !== 'win32' || process.arch !== 'x64') throw Error('Windows x64 required');
mkdirSync('src-tauri/binaries', { recursive: true });
mkdirSync('src-tauri/icons', { recursive: true });
const path = 'src-tauri/binaries/jobs-node-x86_64-pc-windows-msvc.exe';
copyFileSync(process.execPath, path);
if (execFileSync(path, ['--version'], { encoding: 'utf8' }).trim() !== process.version)
  throw Error('Node probe failed');
// Minimal ICO with 32-bit Windows DIB and a monochrome J.
const ico = Buffer.alloc(22 + 40 + 16 * 16 * 4 + 64);
ico[2] = 1;
ico[4] = 1;
ico[6] = 16;
ico[7] = 16;
ico[10] = 1;
ico[12] = 32;
ico.writeUInt32LE(ico.length - 22, 14);
ico[18] = 22;
ico[22] = 40;
ico[26] = 16;
ico[30] = 32;
ico[34] = 1;
ico[36] = 32;
for (let y = 0; y < 16; y++)
  for (let x = 0; x < 16; x++) {
    const ink =
      (x >= 9 && x <= 11 && y >= 4 && y < 13) ||
      (x >= 4 && x < 11 && y >= 3 && y <= 5) ||
      (x >= 4 && x <= 6 && y === 6);
    ico.writeUInt32LE(ink ? 0xffffffff : 0xff181818, 62 + (y * 16 + x) * 4);
  }
writeFileSync('src-tauri/icons/icon.ico', ico);
