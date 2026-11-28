import { Agent } from 'undici';
import { AppError } from '../utils/AppError.js';

/**
 * Minimal RouterOS v7 REST client (https://help.mikrotik.com/docs/display/ROS/REST+API).
 * RouterOS REST verbs: GET = print, PUT = add, PATCH = set, DELETE = remove, POST = run a command.
 * All values travel as strings.
 */
export function createMikrotikClient({ url, username, password, tlsInsecure, timeoutMs }) {
  const base = `${url.replace(/\/$/, '')}/rest`;
  const auth = `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}`;
  const dispatcher = tlsInsecure ? new Agent({ connect: { rejectUnauthorized: false } }) : undefined;

  async function request(method, path, { query, body } = {}) {
    const qs = query ? `?${new URLSearchParams(query)}` : '';
    let res;
    try {
      res = await fetch(`${base}${path}${qs}`, {
        method,
        headers: { Authorization: auth, 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(timeoutMs),
        dispatcher,
      });
    } catch (err) {
      throw new AppError(`MikroTik unreachable: ${err.cause?.code ?? err.name}`, 'NETWORK_UNREACHABLE', 502, {
        cause: err,
      });
    }

    const text = await res.text();
    const data = text ? safeJson(text) : null;
    if (!res.ok) {
      const detail = data?.detail || data?.message || res.statusText;
      const code = res.status === 401 ? 'NETWORK_AUTH_FAILED' : 'NETWORK_COMMAND_FAILED';
      throw new AppError(`MikroTik ${method} ${path} failed: ${detail}`, code, 502);
    }
    return data;
  }

  return {
    get: (path, query) => request('GET', path, { query }),
    add: (path, body) => request('PUT', path, { body }),
    set: (path, body) => request('PATCH', path, { body }),
    remove: (path) => request('DELETE', path),
    command: (path, body) => request('POST', path, { body }),
  };
}

function safeJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return { message: text };
  }
}
