import { test } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../prisma/client.js';

const BASE = process.env.BASE_URL || 'http://127.0.0.1:3000';
const run = Date.now().toString(36);
const PASSWORD = 'Passw0rd!';

async function api(method, path, { token, body, platform } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token && { authorization: `Bearer ${token}` }),
      ...(platform && { 'x-platform-key': process.env.PLATFORM_API_KEY }),
    },
    body: body && JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
}

async function newTenant(name, planCode) {
  const slug = `${name}-${run}`;
  const email = `admin@${name}.test`;
  const r = await api('POST', '/platform/tenants', {
    platform: true, body: { slug, name, planCode, adminEmail: email, adminPassword: PASSWORD },
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return { ...r.body, email, token: await login(slug, email) };
}

async function login(tenant, email) {
  const r = await api('POST', '/auth/login', { body: { tenant, email, password: PASSWORD } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body.accessToken;
}

test('多租户 MVP 端到端', async (t) => {
  const a = await newTenant('acme', 'free');
  const b = await newTenant('globex', 'pro');
  let projectId;
  let member;

  await t.test('租户数据隔离', async () => {
    const created = await api('POST', '/projects', { token: a.token, body: { name: 'A-secret' } });
    assert.equal(created.status, 201);
    projectId = created.body.id;
    assert.deepEqual((await api('GET', '/projects', { token: b.token })).body, []);
    assert.equal((await api('GET', `/projects/${projectId}`, { token: b.token })).status, 404);
    assert.equal((await api('DELETE', `/projects/${projectId}`, { token: b.token })).status, 404);
  });

  await t.test('RLS：绕过应用层过滤也读写不到其他租户', async () => {
    const db = prisma.createClient(process.env.DATABASE_URL);
    const asTenant = (id, fn) => db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.tenant_id', ${id}, true)`;
      return fn(tx);
    });
    try {
      assert.equal(await db.project.count(), 0); // 未设置租户上下文
      assert.equal(await asTenant(b.id, (tx) => tx.project.count({ where: { tenantId: a.id } })), 0);
      await assert.rejects(asTenant(b.id, (tx) => tx.project.create({
        data: { tenantId: a.id, name: 'evil', createdById: a.adminId },
      })));
      await assert.rejects(asTenant(a.id, (tx) => tx.auditLog.deleteMany())); // 日志只可追加
    } finally {
      await db.$disconnect();
    }
  });

  await t.test('角色权限', async () => {
    const r = await api('POST', '/users', { token: a.token, body: { email: 'm@acme.test', password: PASSWORD } });
    assert.equal(r.status, 201);
    member = { id: r.body.id, token: await login(`acme-${run}`, 'm@acme.test') };
    assert.equal((await api('GET', '/users', { token: member.token })).status, 403);
    assert.equal((await api('DELETE', `/projects/${projectId}`, { token: member.token })).status, 403);
    assert.equal((await api('PATCH', `/users/${a.adminId}`, { token: a.token, body: { role: 'MEMBER' } })).status, 409);
  });

  await t.test('并发创建不会超配额', async () => {
    const results = await Promise.all(Array.from({ length: 8 }, (_, i) =>
      api('POST', '/projects', { token: a.token, body: { name: `p${i}` } })));
    assert.equal(results.filter((r) => r.status === 201).length, 2); // 上限 3，已有 1
    assert.equal(results.filter((r) => r.status === 402).length, 6);
  });

  await t.test('功能开关与套餐升级', async () => {
    assert.equal((await api('GET', '/reports/summary', { token: a.token })).status, 403);
    assert.equal((await api('PUT', '/features/reports', { token: a.token, body: { enabled: true } })).status, 403);
    assert.equal((await api('GET', '/reports/summary', { token: b.token })).status, 200);
    await api('PUT', '/features/reports', { token: b.token, body: { enabled: false } });
    assert.equal((await api('GET', '/reports/summary', { token: b.token })).status, 403);

    const sub = (body) => api('PUT', `/platform/tenants/${a.id}/subscription`, { platform: true, body });
    await sub({ planCode: 'free', expiresAt: '2000-01-01T00:00:00Z' });
    assert.equal((await api('GET', '/me', { token: a.token })).status, 402);
    await sub({ planCode: 'pro' });
    assert.equal((await api('GET', '/reports/summary', { token: a.token })).status, 200);
    await sub({ planCode: 'free' });
  });

  await t.test('停用与恢复', async () => {
    const set = (status) => api('PATCH', `/platform/tenants/${a.id}/status`, { platform: true, body: { status } });
    assert.equal((await set('SUSPENDED')).status, 200);
    assert.equal((await api('GET', '/me', { token: a.token })).status, 403);
    assert.equal((await api('GET', '/me', { token: b.token })).status, 200);
    await set('ACTIVE');
    assert.equal((await api('GET', '/me', { token: a.token })).status, 200);
  });

  await t.test('操作日志按租户隔离', async () => {
    const logs = (await api('GET', '/audit-logs?limit=100', { token: a.token })).body.items;
    assert.ok(logs.some((l) => l.action === 'project.create'));
    assert.ok(logs.some((l) => l.action === 'platform.tenant.status'));
    assert.ok(logs.every((l) => l.tenantId === a.id));
  });

  await t.test('按租户限流，互不影响', async () => {
    const results = await Promise.all(Array.from({ length: 70 }, () => api('GET', '/me', { token: a.token })));
    assert.ok(results.some((r) => r.status === 429));
    assert.equal((await api('GET', '/me', { token: b.token })).status, 200);
  });
});
