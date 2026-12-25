import {
  Bind, Body, ConflictException, Controller, Dependencies, Get, HttpException, NotFoundException,
  Param, ParseUUIDPipe, Patch, Post, Req,
} from '@nestjs/common';
import { z } from 'zod';
import { TenantDb } from '../infra/database';
import { Roles } from '../common/decorators';
import { ZodPipe } from '../common/http';
import { hashPassword } from '../common/password';
import { audit } from './audit';

const role = z.enum(['ADMIN', 'MEMBER']);
const createSchema = z.object({
  email: z.string().email().toLowerCase(),
  password: z.string().min(8).max(128),
  role: role.default('MEMBER'),
}).strict();
const updateSchema = z.object({ role: role.optional(), active: z.boolean().optional() }).strict();
const select = { id: true, email: true, role: true, active: true, createdAt: true };

async function assertSeat(tx, plan) {
  if (await tx.user.count({ where: { active: true } }) >= plan.maxUsers) {
    throw new HttpException(`用户数已达套餐上限 (${plan.maxUsers})`, 402);
  }
}

@Controller('users')
@Roles('ADMIN')
@Dependencies(TenantDb)
export class UserController {
  constructor(db) { this.db = db; }

  @Get()
  @Bind(Req())
  list({ auth }) {
    return this.db.run(auth.tenantId, (tx) => tx.user.findMany({ select, orderBy: { createdAt: 'asc' } }));
  }

  @Post()
  @Bind(Req(), Body(new ZodPipe(createSchema)))
  async create({ auth }, { password, ...data }) {
    const passwordHash = await hashPassword(password); // 耗时操作放在事务外
    return this.db.run(auth.tenantId, async (tx) => {
      await this.db.lock(tx, auth.tenantId);
      await assertSeat(tx, auth.plan);
      const user = await tx.user.create({ data: { ...data, passwordHash, tenantId: auth.tenantId }, select });
      await audit(tx, auth, 'user.create', user.id, { role: user.role });
      return user;
    });
  }

  @Patch(':id')
  @Bind(Req(), Param('id', ParseUUIDPipe), Body(new ZodPipe(updateSchema)))
  update({ auth }, id, data) {
    return this.db.run(auth.tenantId, async (tx) => {
      await this.db.lock(tx, auth.tenantId);
      const current = await tx.user.findUnique({ where: { id } });
      if (!current) throw new NotFoundException();
      if (!current.active && data.active) await assertSeat(tx, auth.plan);
      const losesAdmin = current.role === 'ADMIN' && current.active
        && (data.role === 'MEMBER' || data.active === false);
      if (losesAdmin && await tx.user.count({ where: { role: 'ADMIN', active: true } }) <= 1) {
        throw new ConflictException('租户必须保留至少一名管理员');
      }
      const user = await tx.user.update({ where: { id }, data, select });
      await audit(tx, auth, 'user.update', id, data);
      return user;
    });
  }
}
