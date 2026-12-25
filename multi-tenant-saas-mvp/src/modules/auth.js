import { Bind, Body, Controller, Dependencies, Get, HttpCode, Post, Req, Res, UnauthorizedException } from '@nestjs/common';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { TenantDb } from '../infra/database';
import { RateLimiter } from '../infra/rate-limiter';
import { Public } from '../common/decorators';
import { ZodPipe } from '../common/http';
import { hashPassword, verifyPassword } from '../common/password';
import { audit } from './audit';

const loginSchema = z.object({
  tenant: z.string().max(40),
  email: z.string().email().toLowerCase(),
  password: z.string().max(128),
});
// 账号不存在时也做一次哈希比较，避免通过耗时探测账号
const dummyHash = hashPassword('not-a-real-password');

@Controller()
@Dependencies(TenantDb, RateLimiter)
export class AuthController {
  constructor(db, limiter) {
    this.db = db;
    this.limiter = limiter;
  }

  @Post('auth/login')
  @Public()
  @HttpCode(200)
  @Bind(Body(new ZodPipe(loginSchema)), Req(), Res({ passthrough: true }))
  async login(body, req, res) {
    await this.limiter.hit(`login:${req.ip}:${body.tenant}:${body.email}`, 10, res, { failOpen: false });
    const tenant = await this.db.findTenantBySlug(body.tenant);
    const user = tenant && await this.db.run(tenant.id, (tx) => tx.user.findUnique({
      where: { tenantId_email: { tenantId: tenant.id, email: body.email } },
    }));
    const ok = await verifyPassword(body.password, user?.passwordHash ?? await dummyHash);
    if (!user || !user.active || !ok) throw new UnauthorizedException('账号或密码错误');
    if (tenant.status !== 'ACTIVE') throw new UnauthorizedException('租户已停用');

    await this.db.run(tenant.id, (tx) => audit(tx, { tenantId: tenant.id, userId: user.id }, 'auth.login', user.id));
    const accessToken = jwt.sign({ sub: user.id, tid: tenant.id }, process.env.JWT_SECRET, {
      algorithm: 'HS256', expiresIn: '1h',
    });
    return { accessToken };
  }

  @Get('me')
  @Bind(Req())
  me({ auth }) {
    return { tenantId: auth.tenantId, userId: auth.userId, role: auth.role, plan: auth.plan.code };
  }
}
