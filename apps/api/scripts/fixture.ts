import type { Report } from '@jobs/contracts';
export function fixture() {
  const group = 'https://www.facebook.com/groups/example/';
  const entries: Report['entries'] = [];
  const posts = [];
  for (let i = 0; i < 26; i++) {
    const title = [
      'Junior Backend Engineer',
      'Software Engineer',
      'Mobile Developer',
      'Fullstack Developer',
      'Backend Intern',
    ][i % 5]!;
    const company = ['Orbit Labs', 'Forma Studio', 'Kite Works', 'Northwind', 'Layer Systems'][i % 5]!;
    const text =
      company +
      ' • ' +
      title +
      '\n\nBuild reliable APIs and tools for product teams.\nLocation: HCMC or remote.\n\nSample vacancy ' +
      (i + 1);
    const sources = [];
    for (let n = 0; n < (i === 0 ? 2 : 1); n++) {
      const id = String(1000 + 2 * i + n);
      const source = {
        url: group + 'posts/' + id + '/',
        group,
        firstSeenAt: new Date(Date.UTC(2026, 0, 28 - i, n)).toISOString(),
      };
      sources.push(source);
      posts.push({ ...source, id, text });
    }
    const role: Report['entries'][number]['roles'][number] = {
      title,
      location: i === 25 ? '' : 'HCMC · Remote',
      skills: i === 25 ? '' : i % 5 === 2 ? 'Flutter, Dart' : 'Node.js, REST, PostgreSQL',
      experience: i === 25 ? '' : '0–1 year',
      score: i === 25 ? 0 : 92 - i,
      fit: i < 2 ? 'strong' : i === 25 ? 'low' : 'review',
      priority:
        i === 0
          ? 'junior_backend'
          : i === 25
            ? 'other'
            : i % 5 === 4
              ? 'intern'
              : i % 5 === 2 || i % 5 === 3
                ? 'fullstack_mobile'
                : 'software_backend',
      reason:
        i === 25
          ? 'Missing information'
          : 'API experience fits the role. Confirm the working arrangement.',
    };
    const roles = [role];
    if (i === 0)
      roles.push({
        ...role,
        title: 'QA Analyst',
        score: 25,
        fit: 'low',
        priority: 'other',
        reason: 'Different career track.',
      });
    entries.push({ text, sources, category: 'hiring', roles, fit: role.fit });
  }
  return {
    posts,
    groups: [group],
    report: {
      entries,
      model: 'fixture',
      summary: {
        total: 27,
        unique: 26,
        duplicates: 1,
        categories: { hiring: 26 },
        matches: { strong: 2, review: 23, low: 1 },
      },
    },
  };
}
