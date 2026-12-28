import { samplePdf } from './pdf-fixture.ts';
import { expect } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pdfLimit } from '@jobs/contracts';
import app from '../src/index.ts';
import type { Env } from '../src/access.ts';

// Only called with the ephemeral D1 proxy used by the sync suite.
export async function checkCareer(env: Env['Bindings'], jobId: string, pdfPath?: string) {
  const origin = 'http://127.0.0.1:8787';
  const req = async (
    path: string,
    status = 200,
    body?: unknown,
    method = body === undefined ? 'GET' : 'POST',
    other = false,
  ) => {
    const binary = body instanceof Uint8Array;
    const res = await app.request(
      origin + '/api/v1/' + path,
      {
        method,
        headers: {
          Origin: origin,
          'X-Jobs-CSRF': 'workspace',
          'Content-Type': binary ? 'application/pdf' : 'application/json',
        },
        ...(body !== undefined ? { body: binary ? new Uint8Array(body) : JSON.stringify(body) } : {}),
      },
      other ? { ...env, TEST_RUN: 'other' } : env,
    );
    expect(res.status, path).toBe(status);
    return res;
  };
  const { agent } = (await (await req('profiles')).json()) as {
    agent: { profile: object; version: number };
  };
  const snapshot = { ...agent.profile, fullName: 'Example', contact: 'private@example.org' };
  const first = (await (await req('profiles', 201, { name: 'Backend', snapshot })).json()) as {
    id: string;
    profileId: string;
  };
  await req('profiles', 409, { name: 'Backend', snapshot });
  const file = 'cv-versions/' + first.id + '/file';
  const pdf = pdfPath ? readFileSync(pdfPath) : samplePdf();
  await req(file, 400, Buffer.from('fake'));
  await req(file, 400, Buffer.from('%PDF-1.4\ninvalid\n%%EOF'));
  await req(file, 413, new Uint8Array(pdfLimit + 1));
  const uploaded = await req(file, 201, pdf);
  expect(await uploaded.json()).toMatchObject({
    checksum: createHash('sha256').update(pdf).digest('hex'),
  });
  await req(file, 409, pdf);
  const read = await req(file + '?download=1');
  expect(read.headers.get('cache-control')).toContain('no-store');
  expect(read.headers.get('content-disposition')).toContain('attachment');
  expect(Buffer.from(await read.arrayBuffer()).equals(pdf)).toBe(true);
  const draft = {
    company: 'Example',
    cvVersion: first.id,
    status: 'Draft',
    appliedAt: null,
    method: 'Email',
    notes: 'Draft note',
    recipient: 'hr@example.org',
  };
  const create = { jobId, ...draft };
  const { id } = (await (await req('applications', 201, create)).json()) as { id: string };
  await req('applications', 409, create);
  await req('applications', 400, { ...create, status: 'Applied' });
  const path = 'applications/' + id;
  const applied = { ...draft, revision: 1, status: 'Applied', appliedAt: '2026-12-20' };
  await req(path, 200, applied, 'PATCH');
  await req(path, 409, applied, 'PATCH');
  await req(path, 200, { ...applied, status: 'Interview', revision: 2 }, 'PATCH');
  const versionPath = 'profiles/' + first.profileId + '/versions';
  const next = (await (
    await req(versionPath, 201, { previous: 1, snapshot: { ...snapshot, summary: 'New version' } })
  ).json()) as { id: string };
  await req(versionPath, 409, { previous: 1, snapshot });
  await req('cv-versions/' + next.id + '/select', 200, {});
  const publish = 'cv-versions/' + next.id + '/matching';
  await req(publish, 200, { version: agent.version });
  await req(publish, 409, { version: agent.version });
  const profiles = (await (await req('profiles')).json()) as { agent: { profile: object } };
  expect(profiles.agent.profile).toMatchObject({ summary: 'New version' });
  expect(profiles.agent.profile).not.toHaveProperty('contact');
  await req(path, 409, { ...applied, revision: 3, cvVersion: next.id }, 'PATCH');
  expect(await (await req('applications?status=Interview')).json()).toMatchObject({
    items: [{ id, cvVersion: first.id, revision: 3 }],
  });
  expect(await (await req(path + '/events')).json()).toMatchObject([
    { to_status: 'Interview' },
    { to_status: 'Applied' },
    { to_status: 'Draft' },
  ]);
  await req('applications', 201, {
    ...create,
    allowDuplicate: true,
    cvVersion: null,
    status: 'Rejected',
    appliedAt: '2026-12-01',
  });
  await req('applications', 201, {
    ...create,
    allowDuplicate: true,
    cvVersion: next.id,
    status: 'Applied',
    appliedAt: '2026-12-01',
  });
  await req('cv-versions/' + next.id + '/file', 409, pdf);
  if (env.DISCOVER === 'fixture') {
    const large = (await (await req('profiles', 201, { name: 'Large', snapshot })).json()) as {
      id: string;
    };
    const largeFile = 'cv-versions/' + large.id + '/file';
    await req(largeFile, 201, samplePdf(pdfLimit));
    expect((await (await req(largeFile)).arrayBuffer()).byteLength).toBe(pdfLimit);
    await req(file, 404, undefined, 'GET', true);
    await req(file, 404, pdf, 'POST', true);
    await req(path + '/events', 404, undefined, 'GET', true);
    await req('applications', 404, create, 'POST', true);
    expect(await (await req('applications', 200, undefined, 'GET', true)).json()).toMatchObject({
      items: [],
    });
  }
}
