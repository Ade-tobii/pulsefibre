import bcrypt from 'bcryptjs';
import { config } from '../config/index.js';
import { Admin, Plan, Setting } from './models.js';

const DAYS_30 = 30 * 24;

/** PulseFibre's launch plans. Prices and limits can be edited later from the dashboard. */
export const DEFAULT_PLANS = [
  {
    code: 'day-pass',
    category: 'time',
    name: 'Day Pass',
    kind: 'day_pass',
    description: '24 hours of unlimited browsing on 1 device',
    priceNaira: 500,
    durationHours: 24,
    dataCapMb: null,
    downMbps: 5,
    upMbps: 2,
    maxDevices: 1,
    requiresMetering: false,
    sortOrder: 10,
  },
  {
    code: 'lite-10gb',
    category: 'monthly_data',
    name: 'Lite',
    kind: 'data',
    description: '10GB for 30 days. Share with up to 5 devices',
    priceNaira: 3500,
    durationHours: DAYS_30,
    dataCapMb: 10 * 1024,
    downMbps: 5,
    upMbps: 2,
    maxDevices: 5,
    requiresMetering: true,
    sortOrder: 20,
  },
  {
    code: 'plus-25gb',
    category: 'monthly_data',
    name: 'Plus',
    kind: 'data',
    description: '25GB for 30 days. Share with up to 5 devices',
    priceNaira: 6000,
    durationHours: DAYS_30,
    dataCapMb: 25 * 1024,
    downMbps: 10,
    upMbps: 3,
    maxDevices: 5,
    requiresMetering: true,
    sortOrder: 30,
  },
  {
    code: 'unlimited',
    category: 'time',
    name: 'Unlimited',
    kind: 'unlimited',
    description: 'No data limit for 30 days on up to 2 of your own devices',
    priceNaira: 10000,
    durationHours: DAYS_30,
    dataCapMb: null,
    downMbps: 10,
    upMbps: 3,
    maxDevices: 2,
    requiresMetering: false,
    sortOrder: 40,
  },
  {
    code: 'topup-5gb',
    category: 'topup',
    name: 'Top-up 5GB',
    kind: 'topup',
    description: 'Adds 5GB to any active data plan or Flexi bundle (expiry date unchanged)',
    priceNaira: 1500,
    durationHours: null,
    dataCapMb: 5 * 1024,
    downMbps: null,
    upMbps: null,
    maxDevices: null,
    requiresMetering: true,
    sortOrder: 90,
  },
  // Flexi bundles: pay for data, not time. Long expiry so hours without power never waste a purchase.
  {
    code: 'flexi-5gb',
    category: 'bundle',
    name: 'Flexi 5GB',
    kind: 'data',
    description: '5GB that lasts up to 60 days. Use it at your own pace',
    priceNaira: 2000,
    durationHours: 60 * 24,
    dataCapMb: 5 * 1024,
    downMbps: 10,
    upMbps: 3,
    maxDevices: 5,
    requiresMetering: true,
    sortOrder: 60,
  },
  {
    code: 'flexi-10gb',
    category: 'bundle',
    name: 'Flexi 10GB',
    kind: 'data',
    description: '10GB that lasts up to 60 days. Use it at your own pace',
    priceNaira: 3500,
    durationHours: 60 * 24,
    dataCapMb: 10 * 1024,
    downMbps: 10,
    upMbps: 3,
    maxDevices: 5,
    requiresMetering: true,
    sortOrder: 70,
  },
  {
    code: 'flexi-20gb',
    category: 'bundle',
    name: 'Flexi 20GB',
    kind: 'data',
    description: '20GB that lasts up to 90 days. Use it at your own pace',
    priceNaira: 6000,
    durationHours: 90 * 24,
    dataCapMb: 20 * 1024,
    downMbps: 10,
    upMbps: 3,
    maxDevices: 5,
    requiresMetering: true,
    sortOrder: 80,
  },
];

export const DEFAULT_SETTINGS = {
  finance: {
    lineMonthlyCostNaira: 25000,
    otherMonthlyCostNaira: 2000,
    launchDate: null,
    lineMonthlyCapGb: 1000,
    lineResetDay: 1,
  },
  reminders: { expiringSoonHours: 24, dataLowPercent: 80 },
  // Appended to renewal reminders, e.g. "Transfer to GTBank 0123456789 (Your Name) and send the receipt on WhatsApp."
  business: { bankName: '', accountNumber: '', accountName: '', paymentInstructions: '', ownerWhatsapp: '' },
  // Hotspot sharing on time passes (Unlimited / Day Pass): 'watch' = flag it, 'block' = drop shared traffic.
  network: { sharingMode: 'watch' },
};

/** Idempotent: safe to run on every deploy. Never overwrites edited plans or settings. */
export async function seed() {
  for (const plan of DEFAULT_PLANS) await Plan.findOrCreate({ where: { code: plan.code }, defaults: plan });

  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    await Setting.findOrCreate({ where: { key }, defaults: { key, value } });
  }

  const existing = await Admin.findOne({ where: { email: config.admin.email } });
  if (!existing) {
    await Admin.create({
      email: config.admin.email,
      name: config.admin.name,
      passwordHash: await bcrypt.hash(config.admin.password, 12),
    });
  }
}
