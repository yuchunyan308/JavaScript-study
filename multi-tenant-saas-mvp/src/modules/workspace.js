import {
  Bind, Body, Controller, Delete, Dependencies, ForbiddenException, Get, HttpException, NotFoundException,
  Param, ParseUUIDPipe, Post, Query, Req,
} from '@nestjs/common';
import { z } from 'zod';
import { TenantDb } from '../infra/database';
import { Feature, Roles } from '../common/decorators';
import { ZodPipe } from '../common/http';
import { audit } from './audit';

const projectSchema = z.object({ name: z.string().trim().min(1).max(100) }).strict();
const pageSchema = z.object({
  cursor: z.string().regex(/^\d{1,18}$/).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

/** 示例业务资源：新增业务模块时照此模式编写 */
@Controller('projects')
@Dependencies(TenantDb)
export class ProjectController {
  constructor(db) { this.db = db; }

  @Get()
  @Bind(Req())
  list({ auth }) {
    return this.db.run(auth.tenantId, (tx) => tx.project.findMany({ orderBy: { createdAt: 'desc' }, take: 100 }));
  }

  @Get(':id')
  @Bind(Req(), Param('id', ParseUUIDPipe))
  async get({ auth }, id) {
    const project = await this.db.run(auth.tenantId, (tx) => tx.project.findUnique({ where: { id } }));
    if (!project) throw new NotFoundException(); // 其他租户的资源同样返回 404
    return project;
  }

  @Post()
  @Bind(Req(), Body(new ZodPipe(projectSchema)))
  create({ auth }, { name }) {
    return this.db.run(auth.tenantId, async (tx) => {
      await this.db.lock(tx, auth.tenantId); // 锁 → 计数 → 写入，避免并发超配额
      if (await tx.project.count() >= auth.plan.maxProjects) {
        throw new HttpException(`项目数已达套餐上限 (${auth.plan.maxProjects})`, 402);
      }
      const project = await tx.project.create({
        data: { name, tenantId: auth.tenantId, createdById: auth.userId },
      });
      await audit(tx, auth, 'project.create', project.id, { name });
      return project;
    });
  }

  @Delete(':id')
  @Bind(Req(), Param('id', ParseUUIDPipe))
  remove({ auth }, id) {
    return this.db.run(auth.tenantId, async (tx) => {
      const project = await tx.project.findUnique({ where: { id } });
      if (!project) throw new NotFoundException();
      if (auth.role !== 'ADMIN' && project.createdById !== auth.userId) {
        throw new ForbiddenException('只能删除自己创建的项目');
      }
      await tx.project.delete({ where: { id } });
      await audit(tx, auth, 'project.delete', id);
      return { deleted: true };
    });
  }
}

@Controller()
@Dependencies(TenantDb)
export class TenantInfoController {
  constructor(db) { this.db = db; }

  @Get('subscription')
  @Bind(Req())
  usage({ auth }) {
    return this.db.run(auth.tenantId, async (tx) => ({
      plan: auth.plan,
      usage: { users: await tx.user.count({ where: { active: true } }), projects: await tx.project.count() },
    }));
  }

  @Get('reports/summary')
  @Feature('reports')
  @Bind(Req())
  report({ auth }) {
    return this.db.run(auth.tenantId, async (tx) => ({
      users: await tx.user.count(), projects: await tx.project.count(),
    }));
  }

  @Get('audit-logs')
  @Roles('ADMIN')
  @Bind(Req(), Query(new ZodPipe(pageSchema)))
  async logs({ auth }, { cursor, limit }) {
    const rows = await this.db.run(auth.tenantId, (tx) => tx.auditLog.findMany({
      where: cursor ? { id: { lt: BigInt(cursor) } } : {},
      orderBy: { id: 'desc' },
      take: limit,
    }));
    const items = rows.map((r) => ({ ...r, id: r.id.toString() }));
    return { items, nextCursor: items.length === limit ? items.at(-1).id : null };
  }
}
