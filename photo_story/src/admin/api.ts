// 管理后台的接口封装:同源 Cookie 登录,所有修改请求都带 X-Admin 头(服务端用它挡掉跨站请求)
export class ApiError extends Error {
  constructor(message: string, public status: number) { super(message) }
}

type Listener = () => void
let onUnauthorized: Listener = () => {}
export const setUnauthorizedHandler = (fn: Listener) => { onUnauthorized = fn }

export async function api<T = unknown>(method: string, url: string, body?: unknown, opts: { raw?: boolean; contentType?: string } = {}): Promise<T> {
  const headers: Record<string, string> = { 'X-Admin': '1' }
  let payload: BodyInit | undefined
  if (opts.raw) {
    headers['Content-Type'] = opts.contentType ?? 'application/octet-stream'
    payload = body as Blob
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json'
    payload = JSON.stringify(body)
  }
  let res: Response
  try {
    res = await fetch(url, { method, headers, body: payload, credentials: 'same-origin' })
  } catch {
    throw new ApiError('连不上服务器,请检查网络', 0)
  }
  const text = await res.text()
  let data: unknown = {}
  try { data = text ? JSON.parse(text) : {} } catch { /* 非 JSON 响应(比如 Nginx 的错误页) */ }
  if (!res.ok) {
    const msg = (data as { error?: string }).error || `请求失败(${res.status})`
    // 登录接口自己的 401(密码错误)不算“登录过期”
    if (res.status === 401 && !url.endsWith('/login')) onUnauthorized()
    throw new ApiError(msg, res.status)
  }
  return data as T
}

export interface GuestItem { id: string; name: string; text: string; createdAt: string; status: 'pending' | 'published' }

export interface Me {
  id: number; username: string; role: 'admin' | 'user'; maxPhotos: number; photoCount: number; usedBytes: number
}
export interface MeResponse { ok: true; user: Me }

/** 管理员看到的用户列表里的一行 */
export interface UserRow {
  id: number; username: string; role: 'admin' | 'user'; maxPhotos: number; disabled: boolean
  createdAt: string; photoCount: number; pending: number; usedBytes: number
}

export interface DayStat { day: string; views: number; visitors: number }
export interface VisitsResponse {
  days: number; scope: number | null; series: DayStat[]; today: DayStat; total: number; sumViews: number; sumVisitors: number
  byUser?: { id: number; username: string; views: number; visitors: number }[]
}
export interface SystemStats {
  now: string; hostname: string; platform: string; nodeVersion: string; uptimeSystem: number; uptimeApi: number
  cpu: { cores: number; percent: number; load: number[] }
  memory: { total: number; available: number; used: number; processRss: number; processHeap: number }
  net: { rxBps: number; txBps: number; available: boolean }
  disk: { free: number; total: number } | null
  storage: { uploads: number; database: number }
  api: { windowMinutes: number; count: number; avgMs: number; p95Ms: number; maxMs: number; errors: number; perMinute: number[] }
}
