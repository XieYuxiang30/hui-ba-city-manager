import { existsSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const distDir = resolve(process.cwd(), 'dist');
const indexPath = join(distDir, 'index.html');

function fail(message: string): never {
  console.error(`[deploy:check] ${message}`);
  process.exit(1);
}

if (!existsSync(indexPath) || !statSync(indexPath).isFile()) {
  fail('dist/index.html 不存在，请先运行 npm run build');
}

const html = readFileSync(indexPath, 'utf8');
const assets: { attr: string; value: string }[] = [];
const pattern = /(?:src|href)\s*=\s*["']([^"']+)["']/gi;
let match: RegExpExecArray | null;
while ((match = pattern.exec(html)) !== null) {
  assets.push({ attr: match[0].split('=')[0].trim(), value: match[1].trim() });
}

const localAssets = assets.filter(({ value }) =>
  value !== '' && !value.startsWith('#') && !value.startsWith('data:'),
);

if (localAssets.length === 0) {
  fail('index.html 中未找到任何本地资源引用');
}

const problems: string[] = [];
for (const { attr, value } of localAssets) {
  const isAbsoluteUrl = /^(?:[a-z][a-z\d+.-]*:)?\/\//i.test(value) || /^[a-z][a-z\d+.-]*:/i.test(value);
  const isLocalPath = value.startsWith('./') || value.startsWith('../') || value.startsWith('/')
    || /^[^/?#:]+(?:[/?#][^:]*)?$/.test(value);
  if (isAbsoluteUrl || !isLocalPath) {
    problems.push(`${attr}="${value}" 不是相对/根相对路径`);
    continue;
  }

  const clean = value.split(/[?#]/)[0];
  if (!clean) continue;
  const relative = clean.startsWith('/') ? clean.slice(1) : clean;
  const target = resolve(distDir, relative);
  if (!target.startsWith(distDir)) {
    problems.push(`${attr}="${value}" 指向 dist 外部`);
    continue;
  }
  if (!existsSync(target)) {
    problems.push(`${attr}="${value}" 对应文件不存在`);
  }
}

if (problems.length > 0) {
  problems.forEach((problem) => console.error(`[deploy:check] ${problem}`));
  fail(`发现 ${problems.length} 个资源路径问题`);
}

console.log(
  `[deploy:check] 通过：dist/index.html 存在，${localAssets.length} 个资源引用均为相对/根相对路径且文件可访问`,
);
