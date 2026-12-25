import { Injectable } from '@nestjs/common';
import { createClient } from '../../prisma/client';

const TX_OPTIONS = { maxWait: 5000, timeout: 10000 };

/** 业务数据访问的唯一入口：每次都在事务内绑定租户上下文 */
@Injectable()
export class TenantDb {
  constructor() {
    this.client = createClient(process.env.DATABASE_URL);
  }

  async onModuleInit() {
    // 防呆：如果运行账号能绕过 RLS，直接拒绝启动
    const [r] = await this.client.$queryRaw`
      SELECT (rolsuper OR rolbypassrls OR EXISTS (
        SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tableowner = current_user
      )) AS unsafe FROM pg_roles WHERE rolname = current_user`;
    if (r.unsafe) throw new Error('DATABASE_URL 账号可绕过 RLS，请改用 saas_app');
  }

  run(tenantId, work) {
    return this.client.$transaction(async (tx) => {
      // 第三个参数 true = 仅当前事务有效，连接归还连接池后不会串租户
      await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenantId}, true)`;
      return work(tx);
    }, TX_OPTIONS);
  }

  /** 同一租户的配额类写操作串行化，事务结束自动释放 */
  async lock(tx, tenantId) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${tenantId}, 0))`;
  }

  findTenantBySlug(slug) {
    return this.client.tenant.findUnique({ where: { slug } });
  }

  findTenantById(id) {
    return this.client.tenant.findUnique({ where: { id } });
  }

  async onModuleDestroy() {
    await this.client.$disconnect();
  }
}

/** 平台级操作专用（绕过 RLS），只允许 PlatformController 使用 */
@Injectable()
export class PlatformDb {
  constructor() {
    this.client = createClient(process.env.ADMIN_DATABASE_URL);
  }

  async onModuleDestroy() {
    await this.client.$disconnect();
  }
}
