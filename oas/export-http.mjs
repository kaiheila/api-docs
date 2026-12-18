import { execSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const { openapi, info, servers, security, tags, paths, components } = JSON.parse(
  execSync('npx --yes @redocly/cli@1.34.5 bundle kook-openapi.yaml --ext json', {
    cwd: new URL('.', import.meta.url),
    stdio: ['ignore', 'pipe', 'inherit'],
    maxBuffer: 16 * 1024 * 1024,
  }),
);

// 完整文档用部分路径展示说明页，另保留了已废弃的服务器列表接口。
for (const path of [
  '/kmarkdown', '/cardMessage', '/event', '/message-object',
  '/connect-websocket', '/connect-webhook', '/guild/index',
]) {
  delete paths[path];
}

const activeTags = new Set(Object.values(paths).flatMap(item =>
  Object.values(item).flatMap(operation => operation.tags ?? []),
));

// 只保留 HTTP 接口用到的组件。先登记再递归，允许模型循环引用。
const used = { securitySchemes: components.securitySchemes };
function includeRefs(value) {
  if (!value || typeof value !== 'object') return;
  if (value.$ref) {
    const [root, section, kind, name] = value.$ref.split('/');
    if (root !== '#' || section !== 'components' || !Object.hasOwn(components[kind] ?? {}, name)) {
      throw new Error('无法解析引用 ' + value.$ref);
    }
    const group = used[kind] ??= {};
    if (!Object.hasOwn(group, name)) {
      group[name] = components[kind][name];
      includeRefs(group[name]);
    }
  }
  Object.values(value).forEach(includeRefs);
}
includeRefs(paths);

const spec = {
  openapi,
  info: {
    ...info,
    title: 'KOOK 机器人 HTTP API v3',
    description: '使用机器人令牌鉴权时，请在 Authorization 请求头中填写 Bot {token}。',
  },
  servers,
  security,
  tags: tags.filter(tag => activeTags.has(tag.name)),
  paths,
  components: used,
};

writeFileSync(new URL('kook-http-v3.json', import.meta.url), JSON.stringify(spec, null, 2) + '\n');
