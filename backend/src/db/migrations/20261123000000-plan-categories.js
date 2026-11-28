import { DataTypes } from 'sequelize';

/**
 * Plans get a category so the dashboard can group them:
 *   time         – unlimited data for a fixed time (Day Pass, Unlimited)
 *   monthly_data – data cap that expires in 30 days (Lite, Plus)
 *   bundle       – "Flexi" data bundles with long expiry, so power cuts never waste what was paid for
 *   topup        – adds data to an active data plan
 */
export async function up({ context: qi }) {
  await qi.sequelize.transaction(async (transaction) => {
    await qi.addColumn(
      'plans',
      'category',
      { type: DataTypes.ENUM('time', 'monthly_data', 'bundle', 'topup'), allowNull: false, defaultValue: 'time' },
      { transaction },
    );
    await qi.sequelize.query(
      `UPDATE plans SET category = CASE
         WHEN kind = 'topup' THEN 'topup'
         WHEN kind = 'data' AND duration_hours > 30 * 24 THEN 'bundle'
         WHEN kind = 'data' THEN 'monthly_data'
         ELSE 'time' END::enum_plans_category`,
      { transaction },
    );
  });
}

export async function down({ context: qi }) {
  await qi.sequelize.transaction(async (transaction) => {
    await qi.removeColumn('plans', 'category', { transaction });
    await qi.sequelize.query('DROP TYPE IF EXISTS "enum_plans_category"', { transaction });
  });
}
