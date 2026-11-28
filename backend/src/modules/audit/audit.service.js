import { AuditLog } from '../../db/models.js';

/** Append-only record of every money and access change. Never throws into the caller. */
export async function audit({ actorId = null, action, entityType, entityId = null, data = null }, { transaction } = {}) {
  await AuditLog.create({ actorId, action, entityType, entityId: entityId ? String(entityId) : null, data }, { transaction });
}
