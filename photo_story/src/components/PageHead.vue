<script setup lang="ts">
import { computed } from 'vue'
import { PAGE_BY_KEY, type PageKey } from '../pages'

const props = defineProps<{ page: PageKey; title: string; zh?: string; lede?: string }>()
const meta = computed(() => PAGE_BY_KEY[props.page])
</script>

<template>
  <section class="page-head">
    <div class="shell">
      <div class="head-copy">
        <p class="kicker"><b>{{ meta.number }}</b>{{ meta.nav }}</p>
        <h1>{{ title }}<small v-if="zh">{{ zh }}</small></h1>
        <p v-if="lede" class="lede">{{ lede }}</p>
      </div>
    </div>
  </section>
</template>
