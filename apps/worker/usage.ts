import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { appendFile, readFile } from 'node:fs/promises';

export function summarize(
  rows: {
    usage?:
      | {
          input_tokens: number;
          output_tokens: number;
          cached_input_tokens?: number | undefined;
          reasoning_output_tokens?: number | undefined;
        }
      | undefined;
  }[],
) {
  const totals = { calls: rows.length, unmetered: 0, input: 0, cached: 0, output: 0, reasoning: 0 };
  for (const { usage } of rows) {
    if (!usage) {
      totals.unmetered++;
      continue;
    }
    totals.input += usage.input_tokens;
    totals.cached += usage.cached_input_tokens ?? 0;
    totals.output += usage.output_tokens;
    totals.reasoning += usage.reasoning_output_tokens ?? 0;
  }
  return { ...totals, total: totals.input + totals.output };
}

export async function readQuota() {
  const child = spawn('codex', ['app-server'], { windowsHide: true });
  const lines = createInterface({ input: child.stdout });
  const send = (id: number, method: string, params: unknown) => {
    child.stdin.write(JSON.stringify({ id, method, params }) + '\n');
  };
  const timer = setTimeout(() => child.kill(), 30000);
  child.stderr.pipe(process.stderr);
  child.on('error', () => lines.close());
  try {
    send(1, 'initialize', { clientInfo: { name: 'jobs_finder', version: '1.0' } });
    for await (const line of lines) {
      const message = JSON.parse(line);
      if (message.error) throw Error(message.error.message);
      if (message.id === 1) send(2, 'account/rateLimits/read', {});
      if (message.id === 2) {
        const { primary, secondary } = message.result.rateLimits;
        return { time: new Date().toISOString(), primary, secondary };
      }
    }
    throw Error('Không đọc được quota. Kiểm tra codex login status.');
  } finally {
    clearTimeout(timer);
    child.stdin.end();
  }
}

if (import.meta.main) {
  const log = await readFile('data/codex-usage.jsonl', 'utf8').catch((error) => {
    if (error.code === 'ENOENT') return '';
    throw error;
  });
  const totals = summarize(
    log
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line)),
  );
  console.log('Token tích lũy của worker', totals);
  const snapshot = { ...(await readQuota()), totals };
  await appendFile('data/codex-quota.jsonl', JSON.stringify(snapshot) + '\n');
  console.log('Quota chung của tài khoản', snapshot.primary, snapshot.secondary);
}
