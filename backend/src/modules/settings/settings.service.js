import { Setting } from '../../db/models.js';
import { DEFAULT_SETTINGS } from '../../db/seed.js';

export async function getSetting(key) {
  const row = await Setting.findByPk(key);
  return { ...(DEFAULT_SETTINGS[key] ?? {}), ...(row?.value ?? {}) };
}

export async function updateSetting(key, patch) {
  const next = { ...(await getSetting(key)), ...patch };
  await Setting.upsert({ key, value: next });
  return next;
}
