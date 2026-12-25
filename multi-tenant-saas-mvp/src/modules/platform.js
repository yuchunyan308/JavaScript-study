import {
  BadRequestException, Bind, Body, Controller, Dependencies, Get, NotFoundException, Param, ParseUUIDPipe,
  Patch, Post, Put, UseGuards,
} from '@nestjs/common';
import { z } from 'zod';
import { PlatformDb } from '../infra/database';
import { Public } from '../common/decorators';
import { PlatformGuard } from '../common/guards';
import { ZodPipe } from '../common/http';
import { hashPassword } from '../common/password';
import { audit } from './audit';

const tenantSchema = z.object({
  slug: z.string().regex(/^[a-z0-9-]{3,40}$/),
  name: z.string().min(1).max(100),
  planCode: z.string().default('free'),
  adminEmail: z.string().email().toLowerCase(),
  adminPassword: z.string().min(8).max(128),
}).strict();
const statusSchema = z.object({ status: z.enum(['ACTIVE', 'SUSPENDED']) }).strict();
const subscriptionSchema = z.object({
  planCode: z.string(),
  expiresAt: z.string().datetime().nullable().default(null),
}).strict();

@Controller('platform/tenants')
@Public() // 跳过租户 JWT，改用平台密钥
@UseGuards(PlatformGuard)
@Dependencies(PlatformDb)
export class PlatformController {
  constructor(db) { this.db = db; }

  async assertPlan(code) {
    if (!await this.db.client.plan.findUnique({ where: { code } })) throw new BadRequestException('套餐不存在');
  }

  async assertTenant(tx, id) {
    if (!await tx.tenant.findUnique({ where: { id } })) throw new NotFoundException('租户不存在');
  }

  @Get()
  list() {
    return this.db.client.tenant.findMany({ include: { subscription: true }, orderBy: { createdAt: 'desc' }, take: 100 });
  }

  @Post()
  @Bind(Body(new ZodPipe(tenantSchema)))
  async create({ slug, name, planCode, adminEmail, adminPassword }) {
    await this.assertPlan(planCode);
    const passwordHash = await hashPassword(adminPassword);
    // 租户 + 订阅 + 管理员 + 日志：全部成功或全部回滚
    return this.db.client.$transaction(async (tx) => {
      const tenant = await tx.tenant.create({ data: { slug, name, subscription: { create: { planCode } } } });
      const admin = await tx.user.create({
        data: { tenantId: tenant.id, email: adminEmail, passwordHash, role: 'ADMIN' },
      });
      await audit(tx, { tenantId: tenant.id }, 'platform.tenant.create', tenant.id, { planCode });
      return { id: tenant.id, slug, adminId: admin.id };
    });
  }

  @Patch(':id/status')
  @Bind(Param('id', ParseUUIDPipe), Body(new ZodPipe(statusSchema)))
  setStatus(id, { status }) {
    return this.db.client.$transaction(async (tx) => {
      await this.assertTenant(tx, id);
      const tenant = await tx.tenant.update({ where: { id }, data: { status } });
      await audit(tx, { tenantId: id }, 'platform.tenant.status', id, { status });
      return tenant;
    });
  }

  @Put(':id/subscription')
  @Bind(Param('id', ParseUUIDPipe), Body(new ZodPipe(subscriptionSchema)))
  async setSubscription(id, { planCode, expiresAt }) {
    await this.assertPlan(planCode);
    return this.db.client.$transaction(async (tx) => {
      await this.assertTenant(tx, id);
      const data = { planCode, expiresAt };
      const sub = await tx.subscription.upsert({ where: { tenantId: id }, create: { tenantId: id, ...data }, update: data });
      await audit(tx, { tenantId: id }, 'platform.subscription.set', id, data);
      return sub;
    });
  }
}
