/**
 * All Sequelize models in one place. Every feature module uses the same few domain tables
 * (a payment creates a subscription, which the jobs expire, which the dashboard reads),
 * so keeping them together avoids circular imports between modules.
 */
import { DataTypes, Model } from 'sequelize';
import { sequelize } from './sequelize.js';

const id = { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true };

export const PLAN_KINDS = ['unlimited', 'data', 'day_pass', 'topup'];
export const PLAN_CATEGORIES = ['time', 'monthly_data', 'bundle', 'topup'];
export const TENANT_STATUSES = ['active', 'suspended', 'archived'];
export const SUBSCRIPTION_STATUSES = ['scheduled', 'active', 'expired', 'exhausted', 'cancelled'];
export const PAYMENT_METHODS = ['bank_transfer', 'cash', 'pos', 'other'];
export const ACCESS_STATES = ['unknown', 'granted', 'revoked'];
export const TASK_ACTIONS = ['allow', 'block'];
export const TASK_STATUSES = ['pending', 'done', 'dismissed'];
export const NOTIFICATION_TYPES = [
  'payment_recorded',
  'expiring_soon',
  'expired',
  'data_low',
  'data_exhausted',
  'system',
  'sharing_detected',
  'high_usage',
];
export const EXPENSE_CATEGORIES = ['setup', 'monthly', 'other'];

export class Admin extends Model {}
Admin.init(
  {
    id,
    email: { type: DataTypes.STRING, allowNull: false, unique: true },
    name: { type: DataTypes.STRING(120), allowNull: false },
    passwordHash: { type: DataTypes.STRING, allowNull: false },
    lastLoginAt: DataTypes.DATE,
  },
  { sequelize, modelName: 'Admin', tableName: 'admins' },
);

export class Plan extends Model {}
Plan.init(
  {
    id,
    code: { type: DataTypes.STRING(40), allowNull: false, unique: true },
    name: { type: DataTypes.STRING(80), allowNull: false },
    kind: { type: DataTypes.ENUM(...PLAN_KINDS), allowNull: false },
    category: { type: DataTypes.ENUM(...PLAN_CATEGORIES), allowNull: false, defaultValue: 'time' },
    description: DataTypes.STRING(300),
    priceNaira: { type: DataTypes.INTEGER, allowNull: false },
    durationHours: DataTypes.INTEGER, // null for top-ups (they extend data, not time)
    dataCapMb: DataTypes.INTEGER, // null = no data cap
    downMbps: DataTypes.INTEGER,
    upMbps: DataTypes.INTEGER,
    maxDevices: DataTypes.INTEGER,
    requiresMetering: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    isActive: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    sortOrder: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  },
  { sequelize, modelName: 'Plan', tableName: 'plans' },
);

export class Tenant extends Model {}
Tenant.init(
  {
    id,
    fullName: { type: DataTypes.STRING(120), allowNull: false },
    flatLabel: { type: DataTypes.STRING(40), allowNull: false },
    phone: { type: DataTypes.STRING(20), allowNull: false },
    email: DataTypes.STRING,
    notes: DataTypes.TEXT,
    status: { type: DataTypes.ENUM(...TENANT_STATUSES), allowNull: false, defaultValue: 'active' },
    networkUsername: { type: DataTypes.STRING(40), allowNull: false, unique: true },
    networkPasswordEnc: { type: DataTypes.TEXT, allowNull: false },
    // Reconciliation bookkeeping: what we last successfully pushed to the network.
    accessState: { type: DataTypes.ENUM(...ACCESS_STATES), allowNull: false, defaultValue: 'unknown' },
    networkSyncedAt: DataTypes.DATE,
    networkSyncError: DataTypes.TEXT,
    lastSeenAt: DataTypes.DATE,
    termsAcceptedAt: DataTypes.DATE,
    termsVersion: DataTypes.STRING(20),
    sharingFlaggedAt: DataTypes.DATE, // last time the router saw hotspot sharing on a time pass
  },
  { sequelize, modelName: 'Tenant', tableName: 'tenants' },
);

export class Device extends Model {}
Device.init(
  {
    id,
    tenantId: { type: DataTypes.UUID, allowNull: false },
    macAddress: { type: DataTypes.STRING(17), allowNull: false, unique: true },
    label: DataTypes.STRING(60),
    source: { type: DataTypes.ENUM('manual', 'discovered'), allowNull: false, defaultValue: 'manual' },
    firstSeenAt: DataTypes.DATE,
    lastSeenAt: DataTypes.DATE,
  },
  { sequelize, modelName: 'Device', tableName: 'devices' },
);

export class Payment extends Model {}
Payment.init(
  {
    id,
    tenantId: { type: DataTypes.UUID, allowNull: false },
    planId: { type: DataTypes.UUID, allowNull: false },
    subscriptionId: DataTypes.UUID,
    amountNaira: { type: DataTypes.INTEGER, allowNull: false },
    method: { type: DataTypes.ENUM(...PAYMENT_METHODS), allowNull: false },
    reference: { type: DataTypes.STRING(80), unique: true }, // bank ref; unique blocks double-recording
    paidAt: { type: DataTypes.DATE, allowNull: false },
    note: DataTypes.STRING(300),
    recordedById: DataTypes.UUID,
  },
  { sequelize, modelName: 'Payment', tableName: 'payments' },
);

export class Subscription extends Model {}
Subscription.init(
  {
    id,
    tenantId: { type: DataTypes.UUID, allowNull: false },
    planId: { type: DataTypes.UUID, allowNull: false },
    status: { type: DataTypes.ENUM(...SUBSCRIPTION_STATUSES), allowNull: false },
    startsAt: { type: DataTypes.DATE, allowNull: false },
    endsAt: { type: DataTypes.DATE, allowNull: false },
    // Snapshot of the plan at purchase time, so editing a plan never changes what someone bought.
    planName: { type: DataTypes.STRING(80), allowNull: false },
    planKind: { type: DataTypes.ENUM(...PLAN_KINDS), allowNull: false },
    priceNaira: { type: DataTypes.INTEGER, allowNull: false },
    dataCapBytes: DataTypes.BIGINT, // null = unlimited; top-ups increase it
    bytesUsed: { type: DataTypes.BIGINT, allowNull: false, defaultValue: 0 },
    downMbps: DataTypes.INTEGER,
    upMbps: DataTypes.INTEGER,
    maxDevices: DataTypes.INTEGER,
    counterResetAt: DataTypes.DATE, // when the router's per-user counter was zeroed for this subscription
    endedAt: DataTypes.DATE,
    endedReason: DataTypes.STRING(40),
  },
  { sequelize, modelName: 'Subscription', tableName: 'subscriptions' },
);

export class NetworkSession extends Model {}
NetworkSession.init(
  {
    id,
    tenantId: DataTypes.UUID,
    deviceId: DataTypes.UUID,
    username: { type: DataTypes.STRING(40), allowNull: false },
    macAddress: DataTypes.STRING(17),
    ipAddress: DataTypes.STRING(45),
    startedAt: { type: DataTypes.DATE, allowNull: false },
    lastSeenAt: { type: DataTypes.DATE, allowNull: false },
    endedAt: DataTypes.DATE,
    bytesDown: { type: DataTypes.BIGINT, allowNull: false, defaultValue: 0 },
    bytesUp: { type: DataTypes.BIGINT, allowNull: false, defaultValue: 0 },
  },
  { sequelize, modelName: 'NetworkSession', tableName: 'network_sessions' },
);

export class UsageSample extends Model {}
UsageSample.init(
  {
    id: { type: DataTypes.BIGINT, autoIncrement: true, primaryKey: true },
    tenantId: { type: DataTypes.UUID, allowNull: false },
    subscriptionId: DataTypes.UUID,
    sampledAt: { type: DataTypes.DATE, allowNull: false },
    bytesDown: { type: DataTypes.BIGINT, allowNull: false },
    bytesUp: { type: DataTypes.BIGINT, allowNull: false },
  },
  { sequelize, modelName: 'UsageSample', tableName: 'usage_samples', updatedAt: false },
);

/** Last router counter reading per network user, used to turn cumulative counters into deltas. */
export class CounterSnapshot extends Model {}
CounterSnapshot.init(
  {
    username: { type: DataTypes.STRING(40), primaryKey: true },
    bytesDown: { type: DataTypes.BIGINT, allowNull: false, defaultValue: 0 },
    bytesUp: { type: DataTypes.BIGINT, allowNull: false, defaultValue: 0 },
  },
  { sequelize, modelName: 'CounterSnapshot', tableName: 'counter_snapshots', createdAt: false },
);

/** Manual-mode checklist item: something the admin must do on the MTN router by hand. */
export class RouterTask extends Model {}
RouterTask.init(
  {
    id,
    tenantId: { type: DataTypes.UUID, allowNull: false },
    action: { type: DataTypes.ENUM(...TASK_ACTIONS), allowNull: false },
    title: { type: DataTypes.STRING(160), allowNull: false },
    instructions: { type: DataTypes.TEXT, allowNull: false },
    macAddresses: { type: DataTypes.ARRAY(DataTypes.STRING(17)), allowNull: false, defaultValue: [] },
    fingerprint: { type: DataTypes.STRING(400), allowNull: false },
    status: { type: DataTypes.ENUM(...TASK_STATUSES), allowNull: false, defaultValue: 'pending' },
    completedAt: DataTypes.DATE,
  },
  { sequelize, modelName: 'RouterTask', tableName: 'router_tasks' },
);

export class Notification extends Model {}
Notification.init(
  {
    id,
    tenantId: DataTypes.UUID,
    type: { type: DataTypes.ENUM(...NOTIFICATION_TYPES), allowNull: false },
    message: { type: DataTypes.TEXT, allowNull: false },
    whatsappLink: DataTypes.TEXT,
    dedupeKey: { type: DataTypes.STRING(120), allowNull: false, unique: true },
    status: { type: DataTypes.ENUM('open', 'dismissed'), allowNull: false, defaultValue: 'open' },
  },
  { sequelize, modelName: 'Notification', tableName: 'notifications' },
);

export class Expense extends Model {}
Expense.init(
  {
    id,
    label: { type: DataTypes.STRING(120), allowNull: false },
    category: { type: DataTypes.ENUM(...EXPENSE_CATEGORIES), allowNull: false },
    amountNaira: { type: DataTypes.INTEGER, allowNull: false },
    incurredAt: { type: DataTypes.DATEONLY, allowNull: false },
    note: DataTypes.STRING(300),
  },
  { sequelize, modelName: 'Expense', tableName: 'expenses' },
);

export class Setting extends Model {}
Setting.init(
  {
    key: { type: DataTypes.STRING(60), primaryKey: true },
    value: { type: DataTypes.JSONB, allowNull: false },
  },
  { sequelize, modelName: 'Setting', tableName: 'settings', createdAt: false },
);

export class AuditLog extends Model {}
AuditLog.init(
  {
    id: { type: DataTypes.BIGINT, autoIncrement: true, primaryKey: true },
    actorId: DataTypes.UUID,
    action: { type: DataTypes.STRING(60), allowNull: false },
    entityType: { type: DataTypes.STRING(40), allowNull: false },
    entityId: DataTypes.STRING(64),
    data: DataTypes.JSONB,
  },
  { sequelize, modelName: 'AuditLog', tableName: 'audit_logs', updatedAt: false },
);

// Associations
Tenant.hasMany(Device, { foreignKey: 'tenantId', as: 'devices' });
Device.belongsTo(Tenant, { foreignKey: 'tenantId', as: 'tenant' });
Tenant.hasMany(Subscription, { foreignKey: 'tenantId', as: 'subscriptions' });
Subscription.belongsTo(Tenant, { foreignKey: 'tenantId', as: 'tenant' });
Subscription.belongsTo(Plan, { foreignKey: 'planId', as: 'plan' });
Tenant.hasMany(Payment, { foreignKey: 'tenantId', as: 'payments' });
Payment.belongsTo(Tenant, { foreignKey: 'tenantId', as: 'tenant' });
Payment.belongsTo(Plan, { foreignKey: 'planId', as: 'plan' });
Payment.belongsTo(Subscription, { foreignKey: 'subscriptionId', as: 'subscription' });
Tenant.hasMany(NetworkSession, { foreignKey: 'tenantId', as: 'sessions' });
NetworkSession.belongsTo(Tenant, { foreignKey: 'tenantId', as: 'tenant' });
RouterTask.belongsTo(Tenant, { foreignKey: 'tenantId', as: 'tenant' });
Notification.belongsTo(Tenant, { foreignKey: 'tenantId', as: 'tenant' });

export { sequelize };
