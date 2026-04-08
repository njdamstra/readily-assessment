<script setup lang="ts">
import { ref, computed } from 'vue'
import { useRouter } from 'vue-router'
import { useAudit } from '@/composables/useAudit'
import RequirementCard from '@/components/RequirementCard.vue'

const router = useRouter()
const { results, progress, summary, isProcessing } = useAudit()

type Filter = 'all' | 'met' | 'not_met' | 'needs_review'
const activeFilter = ref<Filter>('all')

const filteredResults = computed(() => {
  if (activeFilter.value === 'all') return results.value
  return results.value.filter((r) => r.status === activeFilter.value)
})

const filterTabs = computed(() => [
  { key: 'all' as Filter, label: 'All', count: results.value.length, color: 'gray' },
  { key: 'met' as Filter, label: 'Met', count: summary.value?.met ?? 0, color: 'success' },
  { key: 'not_met' as Filter, label: 'Not Met', count: summary.value?.notMet ?? 0, color: 'error' },
  { key: 'needs_review' as Filter, label: 'Needs Review', count: summary.value?.needsReview ?? 0, color: 'warning' },
])

const progressPercent = computed(() => {
  if (!progress.value.total) return 0
  return Math.round((progress.value.completed / progress.value.total) * 100)
})

const statCards = computed(() => [
  { label: 'Met', value: summary.value?.met ?? 0, bg: 'bg-success-50 dark:bg-success-950', text: 'text-success-700 dark:text-success-300', border: 'border-success-200 dark:border-success-800' },
  { label: 'Not Met', value: summary.value?.notMet ?? 0, bg: 'bg-error-50 dark:bg-error-950', text: 'text-error-700 dark:text-error-300', border: 'border-error-200 dark:border-error-800' },
  { label: 'Needs Review', value: summary.value?.needsReview ?? 0, bg: 'bg-warning-50 dark:bg-warning-950', text: 'text-warning-700 dark:text-warning-300', border: 'border-warning-200 dark:border-warning-800' },
  { label: 'Total', value: progress.value.total, bg: 'bg-gray-50 dark:bg-gray-800', text: 'text-gray-700 dark:text-gray-300', border: 'border-gray-200 dark:border-gray-700' },
])
</script>

<template>
  <div class="mx-auto max-w-5xl p-6">
    <!-- Header -->
    <div class="flex items-center justify-between">
      <div>
        <h1 class="text-2xl font-bold text-gray-900 dark:text-white">Audit Results</h1>
        <p class="mt-1 text-sm text-gray-500 dark:text-gray-400">
          {{ progress.total }} requirements
          <template v-if="summary?.processedAt"> &middot; {{ new Date(summary.processedAt).toLocaleString() }}</template>
        </p>
      </div>
      <button
        class="rounded-lg bg-primary-600 px-4 py-2 text-sm font-medium text-white hover:bg-primary-500 dark:bg-primary-500 dark:hover:bg-primary-400"
        @click="router.push('/')"
      >
        Upload New
      </button>
    </div>

    <!-- Progress bar -->
    <div v-if="isProcessing" class="mt-5">
      <div class="flex items-center justify-between text-xs text-gray-500 dark:text-gray-400">
        <span>Processing requirements...</span>
        <span>{{ progress.completed }}/{{ progress.total }} ({{ progressPercent }}%)</span>
      </div>
      <div class="mt-1.5 h-2 overflow-hidden rounded-full bg-gray-200 dark:bg-gray-700">
        <div class="h-full rounded-full bg-primary-500 transition-all duration-500" :style="{ width: progressPercent + '%' }" />
      </div>
    </div>

    <!-- Summary stat cards -->
    <div class="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
      <div
        v-for="card in statCards"
        :key="card.label"
        :class="[card.bg, card.border, 'rounded-lg border p-3 text-center']"
      >
        <p :class="[card.text, 'text-2xl font-bold']">{{ card.value }}</p>
        <p class="text-xs font-medium text-gray-500 dark:text-gray-400">{{ card.label }}</p>
      </div>
    </div>

    <!-- Filter tabs -->
    <div class="mt-6 flex gap-1 border-b border-gray-200 dark:border-gray-700">
      <button
        v-for="tab in filterTabs"
        :key="tab.key"
        :class="[
          'px-3 py-2 text-sm font-medium transition-colors',
          activeFilter === tab.key
            ? 'border-b-2 border-primary-500 text-primary-600 dark:text-primary-400'
            : 'text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-300',
        ]"
        @click="activeFilter = tab.key"
      >
        {{ tab.label }}
        <span class="ml-1 text-xs opacity-70">({{ tab.count }})</span>
      </button>
    </div>

    <!-- Card list -->
    <TransitionGroup
      tag="div"
      name="card"
      class="mt-4 space-y-3"
    >
      <RequirementCard
        v-for="result in filteredResults"
        :key="result.requirement.number"
        :result="result"
      />
    </TransitionGroup>

    <!-- Empty state -->
    <p v-if="!filteredResults.length && !isProcessing" class="mt-8 text-center text-sm text-gray-400 dark:text-gray-500">
      No results match this filter.
    </p>
  </div>
</template>

<style>
.card-enter-active {
  transition: all 0.3s ease-out;
}
.card-enter-from {
  opacity: 0;
  transform: translateY(12px);
}
</style>
