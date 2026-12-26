'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { build } = require('../scripts/build.js');

const project = path.join(__dirname, '..');

function createSite(t, posts) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'my-blog-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const name of ['templates', 'assets']) {
    fs.cpSync(path.join(project, name), path.join(root, name), { recursive: true });
  }
  fs.mkdirSync(path.join(root, 'posts'));
  for (const [name, source] of Object.entries(posts)) {
    fs.writeFileSync(path.join(root, 'posts', name), source);
  }
  return { root, read: (file) => fs.readFileSync(path.join(root, 'dist', file), 'utf8') };
}

const post = (title, date, body = '본문') => `---\ntitle: ${title}\ndate: ${date}\n---\n${body}`;

test('최신 글부터, 같은 날짜는 파일 이름순으로 보여준다', (t) => {
  const site = createSite(t, {
    'old.md': post('옛글', '2025-01-01'),
    'b.md': post('나', '2026-01-01'),
    'a.md': post('가', '2026-01-01'),
  });
  assert.deepEqual(build(site.root).map(({ slug }) => slug), ['a', 'b', 'old']);
  const links = [...site.read('index.html').matchAll(/href="(posts\/[^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(links, ['posts/a.html', 'posts/b.html', 'posts/old.html']);
  for (const link of links) assert.ok(site.read(link));
});

test('제목을 이스케이프하고 본문의 치환 기호를 그대로 둔다', (t) => {
  const site = createSite(t, { 'a.md': post('<b>&', '2026-01-01', "{{title}} $& $'") });
  build(site.root);
  assert.match(site.read('index.html'), /&lt;b&gt;&amp;<\/a>/);
  assert.ok(site.read('posts/a.html').includes('<p>{{title}} $&amp; $&#39;</p>'));
});

test('글이 없으면 안내 문구를 보여준다', (t) => {
  const site = createSite(t, {});
  build(site.root);
  assert.match(site.read('index.html'), /아직 작성한 글이 없습니다/);
});

test('잘못된 글은 파일 이름과 함께 알리고 이전 결과를 보존한다', (t) => {
  const site = createSite(t, { 'good.md': post('좋은 글', '2026-01-01') });
  build(site.root);
  const cases = [
    ['bad.md', '---\ndate: 2026-01-01\n---\n', /posts\/bad\.md: title/],
    ['bad.md', '---\ntitle: 가\n---\n', /posts\/bad\.md: date가 없습니다/],
    ['bad.md', post('가', '2026-02-30'), /posts\/bad\.md: date는/],
    ['bad.md', post('가', '2026-13-01'), /posts\/bad\.md: date는/],
    ['bad.md', post('가', '2026/01/01'), /posts\/bad\.md: date는/],
    ['Bad Name.md', post('가', '2026-01-01'), /posts\/Bad Name\.md: 파일 이름/],
  ];
  for (const [name, source, expected] of cases) {
    const file = path.join(site.root, 'posts', name);
    fs.writeFileSync(file, source);
    assert.throws(() => build(site.root), expected);
    assert.ok(site.read('posts/good.html'));
    fs.rmSync(file);
  }
});

test('삭제한 글은 다시 빌드하면 사라진다', (t) => {
  const site = createSite(t, { 'a.md': post('가', '2026-01-01') });
  build(site.root);
  fs.rmSync(path.join(site.root, 'posts', 'a.md'));
  build(site.root);
  assert.throws(() => site.read('posts/a.html'), { code: 'ENOENT' });
});

test('apps 폴더의 웹앱을 그대로 복사하고, 삭제한 웹앱은 결과에서도 없앤다', (t) => {
  const site = createSite(t, { 'a.md': post('가', '2026-01-01') });
  build(site.root);
  assert.equal(fs.existsSync(path.join(site.root, 'dist', 'apps')), false);

  const app = path.join(site.root, 'apps', 'todo');
  fs.mkdirSync(path.join(app, 'js'), { recursive: true });
  fs.writeFileSync(path.join(app, 'index.html'), '<p>{{title}}</p>');
  fs.writeFileSync(path.join(app, 'js', 'app.js'), 'let a;');
  build(site.root);
  assert.equal(site.read('apps/todo/index.html'), '<p>{{title}}</p>');
  assert.equal(site.read('apps/todo/js/app.js'), 'let a;');
  assert.ok(site.read('posts/a.html'));

  fs.rmSync(app, { recursive: true });
  build(site.root);
  assert.equal(fs.existsSync(path.join(site.root, 'dist', 'apps', 'todo')), false);
});
