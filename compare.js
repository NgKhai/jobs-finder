import { readFile, writeFile } from 'node:fs/promises';

async function load(name) {
  return JSON.parse(await readFile('data/' + name + '.json', 'utf8'));
}

function bySource(report) {
  const lookup = new Map();
  for (const entry of report.entries) {
    for (const { url } of entry.sources) {
      if (lookup.has(url)) throw new Error('Trùng URL trong báo cáo: ' + url);
      lookup.set(url, entry);
    }
  }
  return lookup;
}

const [baseline, e5, llm, sample] = await Promise.all(
  ['baseline-401', 'e5-401', 'analysis-llm', 'comparison-401'].map(load)
);
const reports = { baseline, e5, llm, previous: await load('codex-v1-401'), codex: await load('analysis-codex') };
const outputFile = 'data/comparison-codex';
const indexes = Object.fromEntries(Object.entries(reports).map(([key, report]) => [key, bySource(report)]));
for (const index of Object.values(indexes)) {
  if (index.size !== sample.posts || [...indexes.baseline].some(([url, item]) => index.get(url)?.text !== item.text)) {
    throw new Error('Nội dung hoặc URL đã thay đổi so với mẫu gốc.');
  }
}

const methods = Object.keys(reports);
const predictions = (url, field) => Object.fromEntries(methods.map(name => {
  const entry = indexes[name].get(url);
  return [name, field === 'category' ? entry.category === 'hiring' : entry.fit ?? 'filtered'];
}));
const labels = sample.labels.map(({ link, expected }) => ({ link, expected, ...predictions(link, 'category') }));
const shortlist = sample.shortlist.map(({ link, title }) => ({ link, title, ...predictions(link, 'fit') }));
// Fixed negative controls from the original snapshot. Each explicitly requires at least four years.
const senior = [4, 9, 13, 15, 17, 22, 27, 30, 41, 47, 51, 54].map(index => {
  const entry = baseline.entries[index];
  const link = entry.sources[0].url;
  return { link, title: entry.text.slice(0, 125), ...predictions(link, 'fit') };
});
const metrics = {};
for (const method of methods) {
  const retained = item => ['review', 'strong'].includes(item[method]);
  metrics[method] = {
    correct: labels.filter(item => item.expected === item[method]).length,
    falsePositive: labels.filter(item => !item.expected && item[method]).length,
    falseNegative: labels.filter(item => item.expected && !item[method]).length,
    retained: shortlist.filter(retained).length,
    seniorRetained: senior.filter(retained).length,
    ...reports[method].summary,
  };
}
const output = { metrics, labels, shortlist, senior };
await writeFile(outputFile + '.json', JSON.stringify(output, null, 2));
const columns = '| Quy tắc | E5 | Qwen đã kiểm tra | Codex cũ | Codex mới |';
const separator = '| --- |' + ' ---: |'.repeat(methods.length);
const table = [
  '# Đối chiếu kết quả tìm việc trên 401 bài Facebook',
  '',
  'Các phương pháp dùng cùng 401 URL và 338 nội dung. Qwen đã kiểm tra có thêm kiểm tra cấp bậc, số năm, bằng chứng CV và nội dung trích dẫn.',
  '',
  '| Chỉ số ' + columns,
  separator,
];
function addRow(label, value) {
  table.push('| ' + [label, ...methods.map(value)].join(' | ') + ' |');
}
addRow('Tin được nhận diện là tuyển dụng', m => metrics[m].categories.hiring);
addRow('Đúng trên mẫu 40 tin', m => metrics[m].correct);
addRow('Bỏ sót tin tuyển dụng trong mẫu', m => metrics[m].falseNegative);
addRow('Nhận nhầm là tin tuyển dụng trong mẫu', m => metrics[m].falsePositive);
addRow('Giữ lại trong 9 tin từng chọn', m => metrics[m].retained);
addRow('Đề xuất nhầm trong 12 tin yêu cầu từ 4 năm', m => metrics[m].seniorRetained);
addRow('Tổng tin cần đọc hoặc phù hợp cao', m => metrics[m].matches.review + metrics[m].matches.strong);
addRow('Phù hợp cao', m => metrics[m].matches.strong);
table.push('', 'Mẫu phân loại gồm 36 bài tuyển và 4 bài khác. Mẫu nhỏ, có thiên lệch. Nhóm 9 tin gồm cả vị trí ngoài TP.HCM và thực tập. Giữ lại là xếp vào mức Cao hoặc Xem thêm. Loại nghĩa là bài không qua bước phân loại tuyển dụng.', '');
const rating = { strong: 'Cao', review: 'Xem thêm', low: 'Thấp', filtered: 'Loại' };
for (const [heading, items] of [['9 tin từng chọn', shortlist], ['12 tin vượt kinh nghiệm', senior]]) {
  table.push('## ' + heading, '', '| Tin gốc ' + columns, separator);
  for (const item of items) {
    const text = item.title.replace(/[\[\]|]/g, ' ').replace(/\s+/g, ' ').slice(0, 70);
    addRow('[' + text + '](' + item.link + ')', method => rating[item[method]]);
  }
  table.push('');
}
{
  table.push('## Tin Codex đề xuất theo thứ tự ưu tiên', '', 'Mỗi bài hiển thị vị trí ưu tiên nhất đủ điều kiện. Điểm đánh giá kỹ năng và kinh nghiệm trong cùng nhóm. Hạng cũ tính trên các bài được đề xuất trước đây.', '');
  const names = { junior_backend:'Junior Backend TP.HCM hoặc remote', software_backend:'Software Engineer và Backend', fullstack_mobile:'Fullstack và Mobile', fresher:'Fresher', intern:'Thực tập', relocation:'Cần chuyển nơi ở' };
  const old = reports.previous.entries.filter(e => ['strong','review'].includes(e.fit));
  let last;
  let rank = 0;
  for (const entry of reports.codex.entries) {
    if (!['strong','review'].includes(entry.fit)) continue;
    const role = entry.roles[0];
    if (last !== role.priority) table.push('', '### ' + names[role.priority], '');
    last = role.priority;
    const previous = old.indexOf(indexes.previous.get(entry.sources[0].url)) + 1;
    const clean = s => s.replace(/[<>\[\]|]/g,' ').replace(/\s+/g,' ');
    table.push(`- **#${++rank}** [${clean(role.title)}](${entry.sources[0].url}) · ${role.score}/100 · ${rating[entry.fit]} · ${previous ? 'trước #' + previous : 'mới'} · ${clean(role.location || 'Chưa rõ địa điểm')} · ${clean(role.reason)}`);
  }
  table.push('', '## Tin từng được đề xuất nhưng nay bị loại', '');
  for (const entry of old) {
    const link = entry.sources[0].url;
    const current = indexes.codex.get(link);
    if (['strong','review'].includes(current.fit)) continue;
    const reason = current.roles[0]?.reason || current.category;
    table.push(`- [${entry.roles[0].title}](${link}) · ${reason}`);
  }
}
await writeFile(outputFile + '.md', table.join('\n'));
console.log(metrics);
