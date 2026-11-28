import { DataTypes } from 'sequelize';

/**
 * - Terms acceptance per tenant (recorded when they accept in the portal).
 * - Hotspot-sharing flag per tenant (set by the router's TTL check on time-based plans).
 * - New notification types for sharing and unusually high usage.
 * - Device limits: data plans allow sharing (5 devices; it uses up their own data);
 *   Unlimited drops to 2 devices.
 */
export async function up({ context: qi }) {
  // ALTER TYPE … ADD VALUE can't be used in the same transaction it's added in; run it first, on its own.
  await qi.sequelize.query(`ALTER TYPE "enum_notifications_type" ADD VALUE IF NOT EXISTS 'sharing_detected'`);
  await qi.sequelize.query(`ALTER TYPE "enum_notifications_type" ADD VALUE IF NOT EXISTS 'high_usage'`);

  await qi.sequelize.transaction(async (transaction) => {
    await qi.addColumn('tenants', 'terms_accepted_at', { type: DataTypes.DATE }, { transaction });
    await qi.addColumn('tenants', 'terms_version', { type: DataTypes.STRING(20) }, { transaction });
    await qi.addColumn('tenants', 'sharing_flagged_at', { type: DataTypes.DATE }, { transaction });

    await qi.sequelize.query(
      `UPDATE plans SET max_devices = 5 WHERE category IN ('monthly_data', 'bundle') AND max_devices < 5`,
      { transaction },
    );
    await qi.sequelize.query(`UPDATE plans SET max_devices = 2 WHERE code = 'unlimited' AND max_devices > 2`, { transaction });
  });
}

export async function down({ context: qi }) {
  await qi.sequelize.transaction(async (transaction) => {
    await qi.removeColumn('tenants', 'terms_accepted_at', { transaction });
    await qi.removeColumn('tenants', 'terms_version', { transaction });
    await qi.removeColumn('tenants', 'sharing_flagged_at', { transaction });
  });
  // Postgres can't drop enum values; the two notification types stay (unused) after a rollback.
}
