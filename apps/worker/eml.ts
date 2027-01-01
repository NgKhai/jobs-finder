import PostalMime from 'postal-mime';
import { readFileSync, statSync } from 'node:fs';
import { mailProvider } from '../../packages/contracts/src/cloud.ts';
import { parseAlert } from './alerts.ts';

export async function inspectMessage(raw: Buffer) {
  const mail = await PostalMime.parse(raw);
  const payload = {
    headers: mail.headers.map((h) => ({ name: h.key, value: h.value })),
    mimeType: 'multipart/alternative',
    parts: [
      ['text/plain', mail.text],
      ['text/html', mail.html],
    ].map(([mimeType, text]) => ({
      mimeType,
      body: { data: Buffer.from(text ?? '').toString('base64url') },
    })),
  };
  return mailProvider.options.flatMap((provider) =>
    parseAlert(provider, payload).map(({ url, id, title, jd }) => ({
      provider,
      url,
      id,
      title,
      level: jd ? 'full' : title ? 'snippet' : 'link',
    })),
  );
}
if (import.meta.main) {
  const path = process.argv[2];
  if (!path?.toLowerCase().endsWith('.eml') || statSync(path).size > 10000000)
    throw Error('Expected .eml up to 10 MB');
  console.log(await inspectMessage(readFileSync(path)));
}
