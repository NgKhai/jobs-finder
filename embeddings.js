import { pipeline } from '@huggingface/transformers';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const model = 'Xenova/multilingual-e5-small';
const version = model + ':q8:mean:v1';
let encoder;

export async function embed(inputs, directory) {
  const path = join(directory, 'vectors.json');
  await mkdir(directory, { recursive: true });
  const cache = await readFile(path, 'utf8').then(JSON.parse).catch(error => {
    if (error.code === 'ENOENT') return {};
    throw error;
  });
  const keys = inputs.map(input => createHash('sha256').update(version + input).digest('hex'));
  const missing = new Map();
  for (const [i, key] of keys.entries()) {
    if (!cache[key]) missing.set(key, inputs[i]);
  }
  if (missing.size) {
    encoder ??= pipeline('feature-extraction', model, {
      dtype: 'q8', cache_dir: 'models',
      session_options: { intraOpNumThreads: 4, interOpNumThreads: 1 },
    });
    const run = await encoder;
    const pending = [...missing].sort((a, b) => a[1].length - b[1].length);
    console.log('E5 multilingual:', pending.length, 'văn bản mới');
    for (let i = 0; i < pending.length; i += 4) {
      const batch = pending.slice(i, i + 4);
      const vectors = await run(batch.map(([, input]) => input), { pooling: 'mean', normalize: true });
      const values = vectors.tolist();
      batch.forEach(([key], j) => { cache[key] = values[j]; });
    }
    const tmp = path + '.' + randomUUID() + '.tmp';
    await writeFile(tmp, JSON.stringify(cache));
    await rename(tmp, path);
  }
  return keys.map(key => cache[key]);
}
