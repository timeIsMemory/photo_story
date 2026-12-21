<script setup lang="ts">
import { computed, ref } from 'vue'
import { isDirty, revert, save, toast, type Key } from '../store'

const props = defineProps<{ keys: Key[]; clearable?: () => void }>()
const busy = ref(false)
const dirty = computed(() => props.keys.some(isDirty))

async function doSave() {
  busy.value = true
  try {
    await save(...props.keys)
    toast('已保存,前台刷新后即可看到')
  } catch (e) {
    toast((e as Error).message, 'err')
  } finally {
    busy.value = false
  }
}
function doClear() {
  if (confirm('清空当前页面里的全部内容?清空后还需要点“保存”才会生效。')) props.clearable?.()
}
</script>

<template>
  <div class="savebar" :class="{ dirty }">
    <p class="msg">
      <template v-if="dirty">有未保存的修改</template>
      <template v-else>所有修改都已保存</template>
    </p>
    <button v-if="clearable" class="btn ghost" :disabled="busy" @click="doClear">清空</button>
    <button class="btn ghost" :disabled="busy || !dirty" @click="revert(...keys)">还原</button>
    <button class="btn primary" :disabled="busy || !dirty" @click="doSave">{{ busy ? '保存中…' : '保存' }}</button>
  </div>
</template>
