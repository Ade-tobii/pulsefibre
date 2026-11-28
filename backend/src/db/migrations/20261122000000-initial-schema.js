import { DataTypes } from 'sequelize';
import {
  ACCESS_STATES,
  EXPENSE_CATEGORIES,
  NOTIFICATION_TYPES,
  PAYMENT_METHODS,
  PLAN_KINDS,
  SUBSCRIPTION_STATUSES,
  TASK_ACTIONS,
  TASK_STATUSES,
  TENANT_STATUSES,
} from '../models.js';

const uuidPk = { type: DataTypes.UUID, primaryKey: true, defaultValue: DataTypes.UUIDV4 };
const timestamps = {
  created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
  updated_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
};
const fk = (table, { nullable = false, onDelete = 'CASCADE' } = {}) => ({
  type: DataTypes.UUID,
  allowNull: nullable,
  references: { model: table, key: 'id' },
  onDelete,
});

export async function up({ context: qi }) {
  await qi.sequelize.transaction(async (transaction) => {
    const opts = { transaction };

    await qi.createTable(
      'admins',
      {
        id: uuidPk,
        email: { type: DataTypes.STRING, allowNull: false, unique: true },
        name: { type: DataTypes.STRING(120), allowNull: false },
        password_hash: { type: DataTypes.STRING, allowNull: false },
        last_login_at: DataTypes.DATE,
        ...timestamps,
      },
      opts,
    );

    await qi.createTable(
      'plans',
      {
        id: uuidPk,
        code: { type: DataTypes.STRING(40), allowNull: false, unique: true },
        name: { type: DataTypes.STRING(80), allowNull: false },
        kind: { type: DataTypes.ENUM(...PLAN_KINDS), allowNull: false },
        description: DataTypes.STRING(300),
        price_naira: { type: DataTypes.INTEGER, allowNull: false },
        duration_hours: DataTypes.INTEGER,
        data_cap_mb: DataTypes.INTEGER,
        down_mbps: DataTypes.INTEGER,
        up_mbps: DataTypes.INTEGER,
        max_devices: DataTypes.INTEGER,
        requires_metering: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
        is_active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
        sort_order: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
        ...timestamps,
      },
      opts,
    );

    await qi.createTable(
      'tenants',
      {
        id: uuidPk,
        full_name: { type: DataTypes.STRING(120), allowNull: false },
        flat_label: { type: DataTypes.STRING(40), allowNull: false },
        phone: { type: DataTypes.STRING(20), allowNull: false },
        email: DataTypes.STRING,
        notes: DataTypes.TEXT,
        status: { type: DataTypes.ENUM(...TENANT_STATUSES), allowNull: false, defaultValue: 'active' },
        network_username: { type: DataTypes.STRING(40), allowNull: false, unique: true },
        network_password_enc: { type: DataTypes.TEXT, allowNull: false },
        access_state: { type: DataTypes.ENUM(...ACCESS_STATES), allowNull: false, defaultValue: 'unknown' },
        network_synced_at: DataTypes.DATE,
        network_sync_error: DataTypes.TEXT,
        last_seen_at: DataTypes.DATE,
        ...timestamps,
      },
      opts,
    );

    await qi.createTable(
      'devices',
      {
        id: uuidPk,
        tenant_id: fk('tenants'),
        mac_address: { type: DataTypes.STRING(17), allowNull: false, unique: true },
        label: DataTypes.STRING(60),
        source: { type: DataTypes.ENUM('manual', 'discovered'), allowNull: false, defaultValue: 'manual' },
        first_seen_at: DataTypes.DATE,
        last_seen_at: DataTypes.DATE,
        ...timestamps,
      },
      opts,
    );

    await qi.createTable(
      'subscriptions',
      {
        id: uuidPk,
        tenant_id: fk('tenants'),
        plan_id: fk('plans', { onDelete: 'RESTRICT' }),
        status: { type: DataTypes.ENUM(...SUBSCRIPTION_STATUSES), allowNull: false },
        starts_at: { type: DataTypes.DATE, allowNull: false },
        ends_at: { type: DataTypes.DATE, allowNull: false },
        plan_name: { type: DataTypes.STRING(80), allowNull: false },
        plan_kind: { type: DataTypes.ENUM(...PLAN_KINDS), allowNull: false },
        price_naira: { type: DataTypes.INTEGER, allowNull: false },
        data_cap_bytes: DataTypes.BIGINT,
        bytes_used: { type: DataTypes.BIGINT, allowNull: false, defaultValue: 0 },
        down_mbps: DataTypes.INTEGER,
        up_mbps: DataTypes.INTEGER,
        max_devices: DataTypes.INTEGER,
        counter_reset_at: DataTypes.DATE,
        ended_at: DataTypes.DATE,
        ended_reason: DataTypes.STRING(40),
        ...timestamps,
      },
      opts,
    );
    // The core invariant: a tenant has at most one active subscription at any moment.
    await qi.sequelize.query(
      `CREATE UNIQUE INDEX subscriptions_one_active_per_tenant ON subscriptions (tenant_id) WHERE status = 'active'`,
      opts,
    );
    await qi.addIndex('subscriptions', ['status', 'ends_at'], opts);
    await qi.addIndex('subscriptions', ['status', 'starts_at'], opts);

    await qi.createTable(
      'payments',
      {
        id: uuidPk,
        tenant_id: fk('tenants', { onDelete: 'RESTRICT' }),
        plan_id: fk('plans', { onDelete: 'RESTRICT' }),
        subscription_id: fk('subscriptions', { nullable: true, onDelete: 'SET NULL' }),
        amount_naira: { type: DataTypes.INTEGER, allowNull: false },
        method: { type: DataTypes.ENUM(...PAYMENT_METHODS), allowNull: false },
        reference: { type: DataTypes.STRING(80), unique: true },
        paid_at: { type: DataTypes.DATE, allowNull: false },
        note: DataTypes.STRING(300),
        recorded_by_id: fk('admins', { nullable: true, onDelete: 'SET NULL' }),
        ...timestamps,
      },
      opts,
    );
    await qi.addIndex('payments', ['paid_at'], opts);
    await qi.addIndex('payments', ['tenant_id', 'paid_at'], opts);

    await qi.createTable(
      'network_sessions',
      {
        id: uuidPk,
        tenant_id: fk('tenants', { nullable: true, onDelete: 'SET NULL' }),
        device_id: fk('devices', { nullable: true, onDelete: 'SET NULL' }),
        username: { type: DataTypes.STRING(40), allowNull: false },
        mac_address: DataTypes.STRING(17),
        ip_address: DataTypes.STRING(45),
        started_at: { type: DataTypes.DATE, allowNull: false },
        last_seen_at: { type: DataTypes.DATE, allowNull: false },
        ended_at: DataTypes.DATE,
        bytes_down: { type: DataTypes.BIGINT, allowNull: false, defaultValue: 0 },
        bytes_up: { type: DataTypes.BIGINT, allowNull: false, defaultValue: 0 },
        ...timestamps,
      },
      opts,
    );
    await qi.addIndex('network_sessions', ['tenant_id', 'started_at'], opts);
    await qi.sequelize.query(
      `CREATE INDEX network_sessions_open ON network_sessions (username, mac_address) WHERE ended_at IS NULL`,
      opts,
    );

    await qi.createTable(
      'usage_samples',
      {
        id: { type: DataTypes.BIGINT, autoIncrement: true, primaryKey: true },
        tenant_id: fk('tenants'),
        subscription_id: fk('subscriptions', { nullable: true, onDelete: 'SET NULL' }),
        sampled_at: { type: DataTypes.DATE, allowNull: false },
        bytes_down: { type: DataTypes.BIGINT, allowNull: false },
        bytes_up: { type: DataTypes.BIGINT, allowNull: false },
        created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
      },
      opts,
    );
    await qi.addIndex('usage_samples', ['tenant_id', 'sampled_at'], opts);
    await qi.addIndex('usage_samples', ['sampled_at'], opts);

    await qi.createTable(
      'counter_snapshots',
      {
        username: { type: DataTypes.STRING(40), primaryKey: true },
        bytes_down: { type: DataTypes.BIGINT, allowNull: false, defaultValue: 0 },
        bytes_up: { type: DataTypes.BIGINT, allowNull: false, defaultValue: 0 },
        updated_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
      },
      opts,
    );

    await qi.createTable(
      'router_tasks',
      {
        id: uuidPk,
        tenant_id: fk('tenants'),
        action: { type: DataTypes.ENUM(...TASK_ACTIONS), allowNull: false },
        title: { type: DataTypes.STRING(160), allowNull: false },
        instructions: { type: DataTypes.TEXT, allowNull: false },
        mac_addresses: { type: DataTypes.ARRAY(DataTypes.STRING(17)), allowNull: false, defaultValue: [] },
        fingerprint: { type: DataTypes.STRING(400), allowNull: false },
        status: { type: DataTypes.ENUM(...TASK_STATUSES), allowNull: false, defaultValue: 'pending' },
        completed_at: DataTypes.DATE,
        ...timestamps,
      },
      opts,
    );
    await qi.addIndex('router_tasks', ['status', 'created_at'], opts);

    await qi.createTable(
      'notifications',
      {
        id: uuidPk,
        tenant_id: fk('tenants', { nullable: true }),
        type: { type: DataTypes.ENUM(...NOTIFICATION_TYPES), allowNull: false },
        message: { type: DataTypes.TEXT, allowNull: false },
        whatsapp_link: DataTypes.TEXT,
        dedupe_key: { type: DataTypes.STRING(120), allowNull: false, unique: true },
        status: { type: DataTypes.ENUM('open', 'dismissed'), allowNull: false, defaultValue: 'open' },
        ...timestamps,
      },
      opts,
    );
    await qi.addIndex('notifications', ['status', 'created_at'], opts);

    await qi.createTable(
      'expenses',
      {
        id: uuidPk,
        label: { type: DataTypes.STRING(120), allowNull: false },
        category: { type: DataTypes.ENUM(...EXPENSE_CATEGORIES), allowNull: false },
        amount_naira: { type: DataTypes.INTEGER, allowNull: false },
        incurred_at: { type: DataTypes.DATEONLY, allowNull: false },
        note: DataTypes.STRING(300),
        ...timestamps,
      },
      opts,
    );

    await qi.createTable(
      'settings',
      {
        key: { type: DataTypes.STRING(60), primaryKey: true },
        value: { type: DataTypes.JSONB, allowNull: false },
        updated_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
      },
      opts,
    );

    await qi.createTable(
      'audit_logs',
      {
        id: { type: DataTypes.BIGINT, autoIncrement: true, primaryKey: true },
        actor_id: fk('admins', { nullable: true, onDelete: 'SET NULL' }),
        action: { type: DataTypes.STRING(60), allowNull: false },
        entity_type: { type: DataTypes.STRING(40), allowNull: false },
        entity_id: DataTypes.STRING(64),
        data: DataTypes.JSONB,
        created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
      },
      opts,
    );
    await qi.addIndex('audit_logs', ['entity_type', 'entity_id'], opts);
  });
}

const TABLES = [
  'audit_logs',
  'settings',
  'expenses',
  'notifications',
  'router_tasks',
  'counter_snapshots',
  'usage_samples',
  'network_sessions',
  'payments',
  'subscriptions',
  'devices',
  'tenants',
  'plans',
  'admins',
];

export async function down({ context: qi }) {
  await qi.sequelize.transaction(async (transaction) => {
    for (const table of TABLES) await qi.dropTable(table, { transaction, cascade: true });
    const [types] = await qi.sequelize.query(
      `SELECT t.typname FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
       WHERE t.typtype = 'e' AND n.nspname = 'public' AND t.typname LIKE 'enum_%'`,
      { transaction },
    );
    for (const { typname } of types) await qi.sequelize.query(`DROP TYPE IF EXISTS "${typname}"`, { transaction });
  });
}
