import { embed } from './embeddings.js';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

// Examples describe intent. No words in a post force a particular class.
const intents = {
  hiring: [
    'Công ty đang tuyển nhân viên làm việc full time. Mô tả công việc, yêu cầu, phúc lợi, gửi CV ứng tuyển.',
    'Bên mình cần tìm người tham gia dự án IT. Anh chị quan tâm inbox nhận JD và mức lương nhé.',
    'We are hiring software engineers, open positions, experience required, benefits, location, apply now.',
    'HCM onsite Java developer 3+ YOE, hợp đồng 6 tháng, offer 30 triệu. Liên hệ Zalo.',
    'Cơ hội việc làm cho sinh viên mới ra trường, mở đơn ứng tuyển chương trình thực tập sinh.',
    'Danh sách job hot đang mở cho Dev, QA, BA, IT Support. Gửi CV cho HR.',
    'Tuyển gấp nhân sự nhiều vị trí, thu nhập theo năng lực, liên hệ phỏng vấn.',
  ],
  seeking: [
    'Em là sinh viên đang tìm công việc thực tập. Anh chị nào có job giới thiệu giúp em với ạ.',
    'Mình cần tìm việc mới, đây là CV, kinh nghiệm của mình và mức lương mong muốn. Open to work.',
  ],
  advertisement: [
    'Tuyển học viên lớp học lập trình thực chiến. Hỗ trợ sửa CV phỏng vấn sau khóa học.',
    'Khuyến mãi bán tài khoản phần mềm giá rẻ, dùng thử, mã giảm giá, dịch vụ thuê theo tháng.',
    'Đăng ký khóa học lập trình, học phí ưu đãi, khai giảng lớp thực chiến có hỗ trợ việc làm.',
    'Cung cấp dịch vụ, giải pháp công nghệ cho doanh nghiệp. Liên hệ để được tư vấn sản phẩm.',
  ],
  discussion: [
    'Chia sẻ kiến thức kỹ thuật và kinh nghiệm lập trình, xu hướng thị trường, câu chuyện ngành IT.',
    'Làm thế nào để học và chuyển nghề? Mọi người có lời khuyên nào cho mình không?',
    'Bài viết hướng dẫn kỹ năng phỏng vấn, cách viết CV và tìm việc cho sinh viên.',
  ],
  unknown: ['Xem thêm ở bình luận', 'Thông tin trong hình bên dưới', 'Một dự án thú vị dành cho cộng đồng'],
};

function cosine(a, b) {
  let score = 0;
  for (let i = 0; i < a.length; i++) score += a[i] * b[i];
  return score;
}


function bestMatch(vector, samples) {
  return Math.max(...samples.map(sample => cosine(vector, sample)));
}

export function classify(body, intro, groups) {
  const scores = Object.keys(intents).map(category => {
    // Hold out the current document even if it is also a labeled example.
    const samples = groups[category].filter(sample => sample !== body);
    return { category, score: 0.7 * bestMatch(body, samples) + 0.3 * bestMatch(intro, samples) };
  });
  scores.sort((a, b) => b.score - a.score);
  return scores[0].category;
}

export function assess(title, vector, intro, heading, groups, skills) {
  const similarity = name => 0.45 * bestMatch(vector, groups[name]) +
    0.25 * bestMatch(intro, groups[name]) + 0.30 * bestMatch(heading, groups[name]);
  const evidence = skills.map((fact, index) => ({ fact, score: cosine(vector, groups.skills[index]) }))
    .sort((a, b) => b.score - a.score);
  // Contrast desired roles with exclusions. Cosine differences are not probabilities.
  const target = similarity('targets');
  const cv = similarity('cv');
  const avoid = similarity('avoid');
  const margin = 0.8 * target + 0.2 * cv - avoid;
  const fit = margin >= 0.015 ? 'strong' : margin >= -0.005 ? 'review' : 'low';
  return {
    title, fit, margin: Number(margin.toFixed(5)),
    evidence: evidence.slice(0, 2).map(item => item.fact),
    reasons: [target > avoid ? 'Gần nhóm công việc mục tiêu hơn nhóm cần tránh' : 'Gần nhóm công việc cần tránh hơn nhóm mục tiêu'],
    similarity: { target, cv, avoid },
  };
}

function excerpt(text) {
  return text.replace(/\s+/g, ' ').trim().slice(0, 1100);
}

export async function infer(entries, profile, directory, segments) {
  const { skills, targets, avoid, summary } = profile;
  for (const list of [skills, targets, avoid, [summary]]) {
    if (!Array.isArray(list) || !list.length || list.some(x => typeof x !== 'string' || !x.trim())) {
      throw new Error('Kiểm tra summary, skills, targets, avoid trong data/profile.json theo profile.example.json');
    }
  }
  if (!entries.length) return [];
  const custom = await readFile(join(directory, 'examples.json'), 'utf8').then(JSON.parse).catch(error => {
    if (error.code === 'ENOENT') return {};
    throw error;
  });
  const examples = { targets, avoid, skills, cv: [summary + '. ' + skills.join('. ')] };
  for (const [name, defaults] of Object.entries(intents)) {
    const samples = custom[name] ?? [];
    if (!Array.isArray(samples) || samples.some(s => typeof s !== 'string' || !s.trim())) {
      throw new Error('Ví dụ phân loại không hợp lệ: ' + name);
    }
    examples[name] = defaults.concat(samples.map(excerpt));
  }

  const documents = entries.map(entry => ({
    entry, roles: segments(entry.text), body: excerpt(entry.text),
  }));
  const inputs = new Set(Object.values(examples).flat());
  for (const { roles, body } of documents) {
    inputs.add(body);
    inputs.add(body.slice(0, 200));
    for (const role of roles) {
      inputs.add(role.title);
      inputs.add(excerpt(role.text));
      inputs.add(excerpt(role.text).slice(0, 200));
    }
  }
  const texts = [...inputs];
  const vectors = await embed(texts.map(s => 'query: ' + s), directory);
  const lookup = new Map(texts.map((text, i) => [text, vectors[i]]));
  const groups = {};
  for (const [name, list] of Object.entries(examples)) {
    groups[name] = list.map(s => lookup.get(s));
  }
  const results = documents.map(({ entry, roles, body }) => {
    const category = classify(lookup.get(body), lookup.get(body.slice(0, 200)), groups);
    if (category !== 'hiring') return { ...entry, category, roles: [] };
    const matches = roles.map(role => {
      const content = excerpt(role.text);
      return assess(role.title, lookup.get(content), lookup.get(content.slice(0, 200)), lookup.get(role.title), groups, skills);
    }).sort((a, b) => b.margin - a.margin);
    return { ...entry, category, roles: matches, fit: matches[0].fit, margin: matches[0].margin };
  });
  return results.sort((a, b) => (b.margin ?? -2) - (a.margin ?? -2));
}
