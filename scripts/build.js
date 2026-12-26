'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { escapeHtml, parseFrontMatter, renderMarkdown } = require('./markdown.js');

const SITE_TITLE = 'my-blog';
const SITE_DESCRIPTION = '마크다운으로 쓰는 블로그';

function isValidDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

function formatDate(value) {
  const [year, month, day] = value.split('-').map(Number);
  return `${year}년 ${month}월 ${day}일`;
}

function readPost(postsDir, fileName) {
  try {
    if (!/^[a-z0-9]+(-[a-z0-9]+)*\.md$/.test(fileName)) {
      throw new Error('파일 이름은 영문 소문자, 숫자, 하이픈만 쓸 수 있습니다.');
    }
    const { data, body } = parseFrontMatter(fs.readFileSync(path.join(postsDir, fileName), 'utf8'));
    if (!data.title) throw new Error('title이 없습니다.');
    if (!data.date) throw new Error('date가 없습니다.');
    if (!isValidDate(data.date)) {
      throw new Error(`date는 실제 날짜를 YYYY-MM-DD 형식으로 써야 합니다: ${data.date}`);
    }
    return {
      slug: fileName.slice(0, -'.md'.length),
      title: data.title,
      date: data.date,
      description: data.description ?? '',
      content: renderMarkdown(body),
    };
  } catch (error) {
    throw new Error(`posts/${fileName}: ${error.message}`, { cause: error });
  }
}

/** {{name}}을 한 번에 치환한다. 치환된 값 안의 {{...}}는 다시 해석하지 않는다. */
function fillTemplate(template, values) {
  return template.replace(/\{\{(\w+)\}\}/g, (_, name) => {
    if (!Object.hasOwn(values, name)) throw new Error(`템플릿에 알 수 없는 항목이 있습니다: ${name}`);
    return values[name];
  });
}

function renderPostList(posts) {
  if (!posts.length) return '<p class="empty">아직 작성한 글이 없습니다.</p>';
  const items = posts.map((post) => {
    const description = post.description ? `\n  <p>${escapeHtml(post.description)}</p>` : '';
    return `<li>
  <h2><a href="posts/${post.slug}.html">${escapeHtml(post.title)}</a></h2>
  <time datetime="${post.date}">${formatDate(post.date)}</time>${description}
</li>`;
  });
  return `<ul class="post-list">\n${items.join('\n')}\n</ul>`;
}

function build(root) {
  const postsDir = path.join(root, 'posts');
  const assetsDir = path.join(root, 'assets');
  const appsDir = path.join(root, 'apps');
  const distDir = path.join(root, 'dist');
  const readTemplate = (name) => fs.readFileSync(path.join(root, 'templates', name), 'utf8');

  // 오류가 나도 이전 결과가 남도록 모든 페이지를 만든 뒤에 dist/를 지운다.
  const posts = fs
    .readdirSync(postsDir)
    .filter((name) => /\.md$/i.test(name))
    .map((name) => readPost(postsDir, name))
    .sort((a, b) => b.date.localeCompare(a.date) || (a.slug < b.slug ? -1 : 1));

  const site = { siteTitle: escapeHtml(SITE_TITLE) };
  const postTemplate = readTemplate('post.html');
  const pages = posts.map((post) => ({
    file: path.join('posts', `${post.slug}.html`),
    html: fillTemplate(postTemplate, {
      ...site,
      title: escapeHtml(post.title),
      description: escapeHtml(post.description || post.title),
      date: post.date,
      dateText: formatDate(post.date),
      content: post.content,
    }),
  }));
  pages.push({
    file: 'index.html',
    html: fillTemplate(readTemplate('index.html'), {
      ...site,
      siteDescription: escapeHtml(SITE_DESCRIPTION),
      posts: renderPostList(posts),
    }),
  });
  fs.accessSync(assetsDir);

  fs.rmSync(distDir, { recursive: true, force: true });
  fs.mkdirSync(path.join(distDir, 'posts'), { recursive: true });
  fs.cpSync(assetsDir, path.join(distDir, 'assets'), { recursive: true });
  // 웹앱은 변환하지 않고 그대로 복사한다. 아직 없을 수도 있다.
  if (fs.existsSync(appsDir)) fs.cpSync(appsDir, path.join(distDir, 'apps'), { recursive: true });
  for (const page of pages) fs.writeFileSync(path.join(distDir, page.file), page.html);
  return posts;
}

if (require.main === module) {
  try {
    const posts = build(path.join(__dirname, '..'));
    console.log(`글 ${posts.length}개를 dist/에 만들었습니다.`);
  } catch (error) {
    console.error(`빌드 실패: ${error.message}`);
    process.exitCode = 1;
  }
}

module.exports = { build };
