/** 必须传入业务事务 tx：业务回滚则日志一起回滚 */
export const audit = (tx, { tenantId, userId }, action, targetId, meta) =>
  tx.auditLog.create({ data: { tenantId, actorId: userId ?? null, action, targetId, meta } });
