<script setup lang="ts">
import { onMounted, ref } from 'vue'
import PageHead from '../components/PageHead.vue'
import { listMessages, postMessage, type GuestMessage } from '../api'

const messages = ref<GuestMessage[]>([])
const state = ref<'loading' | 'ready' | 'error'>('loading')
const name = ref('')
const text = ref('')
const website = ref('') // 蜜罐字段：真人看不到，机器人会填
const sending = ref(false)
const notice = ref<{ kind: 'ok' | 'err'; msg: string } | null>(null)

async function load() {
  state.value = 'loading'
  try { messages.value = await listMessages(); state.value = 'ready' } catch { state.value = 'error' }
}
onMounted(load)

async function submit() {
  if (sending.value) return
  const n = name.value.trim(); const t = text.value.trim()
  if (!n || !t) { notice.value = { kind: 'err', msg: '昵称和留言都要写一点哦。' }; return }
  sending.value = true
  notice.value = null
  try {
    const r = await postMessage({ name: n, text: t, website: website.value })
    notice.value = { kind: 'ok', msg: r.status === 'pending' ? '收到啦，审核通过后会显示在这里。' : '留言成功。' }
    text.value = ''
    if (r.status === 'published') await load()
  } catch (e) {
    notice.value = { kind: 'err', msg: e instanceof Error ? e.message : '提交失败，请稍后再试。' }
  } finally { sending.value = false }
}
const fmt = (iso: string) => iso.slice(0, 10).replace(/-/g, '.')
</script>

<template>
  <div>
    <PageHead page="guestbook" title="Echo" zh="留 言" lede="来过就留一句话吧。留言会先经过我的审核，再出现在下面。" />
    <section class="shell body">
      <form class="form card" @submit.prevent="submit">
        <label>
          <span>昵称</span>
          <input v-model="name" maxlength="20" autocomplete="nickname" placeholder="怎么称呼你" required />
        </label>
        <label>
          <span>想说的话 <small>{{ text.length }}/300</small></span>
          <textarea v-model="text" maxlength="300" rows="4" placeholder="写点什么吧……" required></textarea>
        </label>
        <input v-model="website" class="hp" type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true" />
        <div class="row">
          <button class="btn" type="submit" :disabled="sending">{{ sending ? '发送中…' : '留下这句话' }}</button>
          <p v-if="notice" class="notice" :class="notice.kind" role="status">{{ notice.msg }}</p>
        </div>
      </form>

      <div class="section-title"><h2>他们说</h2><span>MESSAGES</span></div>
      <p v-if="state === 'loading'" class="hint">读取中…</p>
      <p v-else-if="state === 'error'" class="hint">留言服务暂时连不上。<button class="link" @click="load">重试</button></p>
      <p v-else-if="!messages.length" class="hint">还没有人留言，来当第一个吧。</p>
      <ul v-else class="msgs">
        <li v-for="m in messages" :key="m.id" class="card">
          <p class="t">{{ m.text }}</p>
          <footer><b>{{ m.name }}</b><time>{{ fmt(m.createdAt) }}</time></footer>
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.body { padding-bottom: 80px; }
.form { max-width: 640px; padding: 26px; display: grid; gap: 18px; margin-bottom: 56px; position: relative; }
label { display: grid; gap: 8px; }
label > span { font: 11px / 1 var(--mono); letter-spacing: .2em; color: var(--muted); display: flex; justify-content: space-between; }
label small { color: var(--dim); }
input:not(.hp), textarea { width: 100%; padding: 12px 14px; background: rgba(7, 11, 16, .6); border: 1px solid var(--line); border-radius: 10px; color: var(--paper); transition: border-color .2s; resize: vertical; }
input:not(.hp):focus, textarea:focus { outline: none; border-color: var(--ember); }
.hp { position: absolute; left: -9999px; width: 1px; height: 1px; opacity: 0; }
.row { display: flex; gap: 18px; align-items: center; flex-wrap: wrap; }
.notice { font-size: 13px; }
.notice.ok { color: var(--sea); } .notice.err { color: var(--rose); }
.hint { color: var(--muted); padding: 10px 0; }
.link { color: var(--ember); text-decoration: underline; margin-left: 8px; }
.msgs { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 16px; }
.msgs li { padding: 20px 22px; display: flex; flex-direction: column; justify-content: space-between; gap: 18px; }
.t { font: 400 16px / 1.8 var(--cn); white-space: pre-wrap; overflow-wrap: anywhere; }
footer { display: flex; justify-content: space-between; align-items: baseline; font-size: 13px; }
footer b { color: var(--sea); font-weight: 500; }
footer time { font: 10px / 1 var(--mono); letter-spacing: .14em; color: var(--dim); }
</style>
