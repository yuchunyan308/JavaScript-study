const { createClient } = require('./client');

const plans = [
  { code: 'free', name: '免费版', maxUsers: 3, maxProjects: 3, rateLimitPerMin: 60, features: [] },
  { code: 'pro', name: '专业版', maxUsers: 50, maxProjects: 500, rateLimitPerMin: 600, features: ['reports'] },
];

async function main() {
  const db = createClient(process.env.ADMIN_DATABASE_URL);
  try {
    for (const plan of plans) {
      await db.plan.upsert({ where: { code: plan.code }, create: plan, update: plan });
    }
    const url = new URL(process.env.DATABASE_URL);
    if (url.username !== 'saas_app') throw new Error('DATABASE_URL 必须使用 saas_app 角色');
    const password = decodeURIComponent(url.password).replace(/'/g, "''");
    await db.$executeRawUnsafe(`ALTER ROLE saas_app LOGIN PASSWORD '${password}'`);
    console.log('seed 完成');
  } finally {
    await db.$disconnect();
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
