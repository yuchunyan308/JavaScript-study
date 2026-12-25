import {
  Dependencies, ForbiddenException, HttpException, Injectable, UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import jwt from 'jsonwebtoken';
import { createHash, timingSafeEqual } from 'node:crypto';
import { TenantDb } from '../infra/database';
import { RateLimiter } from '../infra/rate-limiter';
import { isFeatureOn } from '../modules/features';

const meta = (reflector, key, ctx) => reflector.getAllAndOverride(key, [ctx.getHandler(), ctx.getClass()]);
const sha = (s) => createHash('sha256').update(s).digest();

/** 第 1 层：按 IP 限流，保护认证之前的开销 */
@Injectable()
@Dependencies(RateLimiter)
export class IpRateGuard {
  constructor(limiter) { this.limiter = limiter; }

  async canActivate(ctx) {
    const http = ctx.switchToHttp();
    const limit = Number(process.env.IP_RATE_LIMIT || 1000);
    await this.limiter.hit(`ip:${http.getRequest().ip}`, limit, http.getResponse());
    return true;
  }
}

/** 第 2 层：认证 → 租户状态 → 订阅 → 租户限流 → 角色 → 功能开关 */
@Injectable()
@Dependencies(Reflector, TenantDb, RateLimiter)
export class AuthGuard {
  constructor(reflector, db, limiter) {
    this.reflector = reflector;
    this.db = db;
    this.limiter = limiter;
  }

  async canActivate(ctx) {
    if (meta(this.reflector, 'public', ctx)) return true;
    const req = ctx.switchToHttp().getRequest();
    const res = ctx.switchToHttp().getResponse();

    let claims;
    try {
      const token = (req.headers.authorization || '').replace(/^Bearer /, '');
      claims = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
    } catch {
      throw new UnauthorizedException('令牌无效或已过期');
    }

    // 每次从数据库读取，停用租户/用户、降级角色可立即生效
    const tenant = await this.db.findTenantById(claims.tid);
    if (!tenant) throw new UnauthorizedException();
    if (tenant.status !== 'ACTIVE') throw new ForbiddenException('租户已停用');

    const { user, subscription, flag } = await this.db.run(tenant.id, async (tx) => {
      const key = meta(this.reflector, 'feature', ctx);
      return {
        user: await tx.user.findUnique({ where: { id: claims.sub } }),
        subscription: await tx.subscription.findUnique({
          where: { tenantId: tenant.id }, include: { plan: true },
        }),
        flag: key ? await tx.featureFlag.findUnique({
          where: { tenantId_key: { tenantId: tenant.id, key } },
        }) : null,
      };
    });
    if (!user || !user.active) throw new UnauthorizedException('用户不可用');
    if (!subscription || (subscription.expiresAt && subscription.expiresAt <= new Date())) {
      throw new HttpException('订阅已过期', 402);
    }

    await this.limiter.hit(`tenant:${tenant.id}`, subscription.plan.rateLimitPerMin, res);

    const roles = meta(this.reflector, 'roles', ctx);
    if (roles && !roles.includes(user.role)) throw new ForbiddenException('权限不足');

    const feature = meta(this.reflector, 'feature', ctx);
    if (feature && !isFeatureOn(subscription.plan, feature, flag)) {
      throw new ForbiddenException(`功能未开启: ${feature}`);
    }

    req.auth = { tenantId: tenant.id, userId: user.id, role: user.role, plan: subscription.plan };
    return true;
  }
}

/** 平台运营接口：独立的密钥认证，与租户账号体系分开 */
@Injectable()
export class PlatformGuard {
  canActivate(ctx) {
    const key = ctx.switchToHttp().getRequest().headers['x-platform-key'] || '';
    if (!timingSafeEqual(sha(String(key)), sha(process.env.PLATFORM_API_KEY))) {
      throw new UnauthorizedException('平台密钥错误');
    }
    return true;
  }
}
