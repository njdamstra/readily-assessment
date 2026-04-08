<script setup lang="ts">
import { ref, computed, type DeepReadonly } from 'vue'
import type { AuditResult } from '@/types/audit'

const props = defineProps<{ result: AuditResult | DeepReadonly<AuditResult> }>()

const expanded = ref(false)

const statusConfig = computed(() => {
  const map = {
    met: { label: 'Met', bg: 'bg-success-100 dark:bg-success-900', text: 'text-success-700 dark:text-success-300', ring: 'ring-success-500/20' },
    not_met: { label: 'Not Met', bg: 'bg-error-100 dark:bg-error-900', text: 'text-error-700 dark:text-error-300', ring: 'ring-error-500/20' },
    needs_review: { label: 'Needs Review', bg: 'bg-warning-100 dark:bg-warning-900', text: 'text-warning-700 dark:text-warning-300', ring: 'ring-warning-500/20' },
  } as const
  return map[props.result.status]
})

const confidenceColor = computed(() => {
  const c = props.result.confidence
  if (c >= 90) return 'text-success-600 dark:text-success-400'
  if (c >= 70) return 'text-warning-600 dark:text-warning-400'
  return 'text-error-600 dark:text-error-400'
})

const hasEvidence = computed(() => props.result.evidence || props.result.alternateEvidence.length > 0)
</script>

<template>
  <div class="rounded-lg border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-gray-800">
    <!-- Header -->
    <div class="flex items-center justify-between gap-3">
      <div class="flex items-center gap-3">
        <span class="text-sm font-semibold text-gray-500 dark:text-gray-400">#{{ result.requirement.number }}</span>
        <span :class="[statusConfig.bg, statusConfig.text, statusConfig.ring, 'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset']">
          {{ statusConfig.label }}
        </span>
      </div>
      <span :class="[confidenceColor, 'text-sm font-semibold']">{{ result.confidence }}%</span>
    </div>

    <!-- Requirement text -->
    <p class="mt-2 text-sm leading-relaxed text-gray-700 dark:text-gray-300">{{ result.requirement.text }}</p>

    <!-- Expand toggle -->
    <button
      v-if="hasEvidence || result.auditorNotes"
      class="mt-3 flex items-center gap-1 text-xs font-medium text-primary-600 hover:text-primary-500 dark:text-primary-400 dark:hover:text-primary-300"
      @click="expanded = !expanded"
    >
      <svg :class="['h-4 w-4 transition-transform', expanded && 'rotate-90']" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7" /></svg>
      {{ expanded ? 'Hide' : 'Show' }} Evidence
    </button>

    <!-- Expandable evidence -->
    <div v-if="expanded" class="mt-3 space-y-3">
      <!-- Primary evidence -->
      <div v-if="result.evidence" class="rounded-md border border-gray-100 bg-gray-50 p-3 dark:border-gray-600 dark:bg-gray-700/50">
        <div class="flex items-baseline justify-between">
          <span class="text-xs font-bold text-gray-900 dark:text-white">{{ result.evidence.policyId }} — {{ result.evidence.policyTitle }}</span>
          <span class="text-xs text-gray-500 dark:text-gray-400">p. {{ result.evidence.pageNumber }}/{{ result.evidence.totalPages }}</span>
        </div>
        <blockquote class="mt-2 border-l-2 border-primary-400 pl-3 text-xs italic text-gray-600 dark:border-primary-500 dark:text-gray-300">
          "{{ result.evidence.quotedExcerpt }}"
        </blockquote>
        <p class="mt-1.5 text-xs text-gray-500 dark:text-gray-400">{{ result.evidence.relevanceExplanation }}</p>
      </div>

      <!-- No evidence for not_met -->
      <p v-else-if="result.status === 'not_met'" class="text-xs italic text-gray-400 dark:text-gray-500">No matching policy evidence found.</p>

      <!-- Alternate evidence -->
      <div v-for="(alt, i) in result.alternateEvidence" :key="i" class="rounded border border-dashed border-gray-200 p-2 dark:border-gray-600">
        <span class="text-xs font-medium text-gray-700 dark:text-gray-300">{{ alt.policyId }} — {{ alt.policyTitle }}</span>
        <span class="ml-2 text-xs text-gray-400">p. {{ alt.pageNumber }}</span>
        <p class="mt-1 text-xs text-gray-500 dark:text-gray-400">{{ alt.relevanceExplanation }}</p>
      </div>

      <!-- Auditor notes -->
      <p v-if="result.auditorNotes" class="text-xs italic text-gray-500 dark:text-gray-400">{{ result.auditorNotes }}</p>
    </div>
  </div>
</template>
