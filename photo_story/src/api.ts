import { siteUser } from './site'

export interface GuestMessage { id: string; name: string; text: string; createdAt: string }

async function json<T>(res: Response): Promise<T> {
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error((body as { error?: string }).error || `请求失败（${res.status}）`)
  return body as T
}

export async function listMessages(): Promise<GuestMessage[]> {
  const res = await fetch(`/api/u/${siteUser}/guestbook`, { headers: { Accept: 'application/json' } })
  const body = await json<{ messages: GuestMessage[] }>(res)
  return body.messages
}

export async function postMessage(input: { name: string; text: string; website?: string }): Promise<{ status: 'pending' | 'published' }> {
  const res = await fetch(`/api/u/${siteUser}/guestbook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
  return json(res)
}
