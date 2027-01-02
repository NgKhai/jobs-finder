export type Vacancy = {
  id: string;
  title: string;
  source: string;
  body: string;
  hash: string;
  seen: string;
  employer?: string | null;
  location?: string | null;
  skills?: string | null;
  experience?: string | null;
  requisition?: string | null;
  verifiedApply?: string | null;
  posted?: string | null;
};
export type Evidence = 'employer-code' | 'verified-url' | 'company-role' | 'same-content';
export type Pair = { left: string; right: string; reason: Evidence; automatic: boolean };
const norm = (s?: string | null) =>
  (s ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replaceAll('đ', 'd')
    .replace(/[^a-z0-9+#]+/g, ' ')
    .trim();
const company = (s?: string | null) =>
  norm(s)
    .replace(/^(?:cong ty |tnhh |co phan |cp )+/, '')
    .replace(/ (?:vn|vietnam|viet nam|inc|ltd|jsc|co ltd)$/, '')
    .trim();
const city = (s: string) =>
  /ho chi minh|hcm|sai gon/.test(s) ? 'hcm' : /ha noi|hanoi/.test(s) ? 'hn' : s;
function roleKey(title: string) {
  return norm(title)
    .replace(/\b(developers?|dev|engineers?|lap trinh vien)\b/g, 'dev')
    .replace(/\b(intern|fresher|junior|middle|senior|years?|nam|\d+)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
function describe(v: Vacancy, role: string) {
  const body = norm(v.body.slice(0, 600));
  const name = company(v.employer);
  const level = norm(v.title + ' ' + (v.experience ?? '')).match(
    /\b(intern|junior|senior|middle|fresher|lead)\b/,
  )?.[0];
  const skills = new Set(
    norm(v.skills)
      .split(' ')
      .filter(
        (x) => x.length > 1 && !/^(?:tieng|anh|hoac|kinh|nghiem|giao|tiep|va|and|the|co|ban)$/.test(x),
      ),
  );
  return {
    ...v,
    role,
    body: ' ' + body + ' ',
    name,
    level,
    skills,
    city: city(norm(v.location)),
    day: Date.parse(v.posted || v.seen),
  };
}
export function candidates(rows: Vacancy[]): Pair[] {
  // Only normalize JD bodies for roles with an employer anchor or shared content.
  const counts = new Map<string, number>();
  const hashes = new Set<string>(),
    repeated = new Set<string>(),
    anchors = new Set<string>();
  const roleKeys = rows.map((v) => {
    counts.set(v.source, (counts.get(v.source) ?? 0) + 1);
    if (hashes.has(v.hash)) repeated.add(v.hash);
    hashes.add(v.hash);
    const role = roleKey(v.title);
    if (v.employer) anchors.add(role);
    return role;
  });
  const items = rows.flatMap((v, i) =>
    anchors.has(roleKeys[i]!) || repeated.has(v.hash) || v.verifiedApply
      ? [describe(v, roleKeys[i]!)]
      : [],
  );
  const blocks = new Map<string, typeof items>();
  const pairs: Pair[] = [];
  for (const a of items) {
    const keys = ['hash:' + a.hash];
    if (a.role) keys.push('role:' + a.role);
    if (a.verifiedApply) keys.push('url:' + a.verifiedApply);
    if (a.name && a.requisition) keys.push('ref:' + a.name + ':' + a.requisition.toUpperCase());
    const seen = new Set<string>();
    for (const key of keys) {
      const group = blocks.get(key) ?? [];
      for (const b of group) {
        if (seen.has(b.id) || a.id === b.id || a.source === b.source) continue;
        if (!a.name && !b.name && a.hash !== b.hash && !a.verifiedApply) continue;
        seen.add(b.id);
        if (a.hash === b.hash && norm(a.title) !== norm(b.title)) continue;
        if (a.name && b.name && a.name !== b.name) continue;
        if (a.level && b.level && a.level !== b.level) continue;
        if (
          a.requisition &&
          b.requisition &&
          a.requisition.toUpperCase() !== b.requisition.toUpperCase()
        )
          continue;
        if (a.verifiedApply && b.verifiedApply && a.verifiedApply !== b.verifiedApply) continue;
        const sameCode =
          a.name &&
          a.name === b.name &&
          a.requisition &&
          a.requisition.toUpperCase() === b.requisition?.toUpperCase();
        const sameURL = a.verifiedApply && a.verifiedApply === b.verifiedApply;
        const name = a.name || b.name;
        const mentions =
          name.length >= 3 &&
          !/^(?:software|company|it|tech|group|global|solutions|developer|services)$/.test(name) &&
          (a.name || a.body.includes(' ' + name + ' ')) &&
          (b.name || b.body.includes(' ' + name + ' '));
        const close =
          a.role &&
          a.role === b.role &&
          a.city &&
          a.city === b.city &&
          Math.abs(a.day - b.day) <= 45 * 86400000;
        const common = [...a.skills].some((k) => b.skills.has(k));
        const reason = sameURL
          ? 'verified-url'
          : sameCode
            ? 'employer-code'
            : a.hash === b.hash
              ? 'same-content'
              : close && mentions && (common || a.name === b.name)
                ? 'company-role'
                : null;
        if (!reason) continue;
        // A posting identifier cannot distinguish multiple roles advertised together.
        const automatic =
          !!(sameURL || sameCode) &&
          counts.get(a.source) === 1 &&
          counts.get(b.source) === 1 &&
          a.role === b.role &&
          !!a.role &&
          // Explicit, differing experience bands need a person to compare them.
          (!a.experience || !b.experience || norm(a.experience) === norm(b.experience)) &&
          (a.title.match(/\d+/g) ?? []).join(',') === (b.title.match(/\d+/g) ?? []).join(',') &&
          (!a.city || !b.city || a.city === b.city);
        pairs.push({
          left: a.id < b.id ? a.id : b.id,
          right: a.id < b.id ? b.id : a.id,
          reason,
          automatic,
        });
      }
      group.push(a);
      blocks.set(key, group);
    }
  }
  return pairs.sort((a, b) => a.left.localeCompare(b.left) || a.right.localeCompare(b.right));
}
