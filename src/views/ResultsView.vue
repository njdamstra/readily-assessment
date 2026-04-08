<script setup lang="ts">
import { ref, computed, watch, nextTick, type DeepReadonly } from 'vue'
import type { AuditResult, AuditSummary, AuditWarning, Requirement, Evidence } from '@/types/audit'
import RequirementCard from '@/components/RequirementCard.vue'
import EvidenceSearchModal from '@/components/EvidenceSearchModal.vue'
import { cn } from '@/utils/cn'
import { serializeAuditCsv, downloadCsv, sanitizeFilename } from '@/utils/exportCsv'

const props = defineProps<{
  results: DeepReadonly<AuditResult[]>
  requirements: DeepReadonly<Requirement[]>
  progress: { completed: number; total: number }
  summary: AuditSummary | null
  isProcessing: boolean
  documentTitle: string
  warnings: DeepReadonly<AuditWarning[]>
  retryingRequirements: ReadonlySet<number>
}>()

const emit = defineEmits<{
  'new-audit': []
  'retry-requirement': [reqNumber: number]
  'update-status': [reqNumber: number, status: 'met' | 'not_met' | 'needs_review']
  'update-evidence': [reqNumber: number, evidence: Evidence]
  'add-requirement': [text: string, referenceSection: string | null]
  'edit-requirement': [reqNumber: number, text: string, referenceSection: string | null]
  'delete-requirement': [reqNumber: number]
  'update-explanation': [reqNumber: number, explanation: string]
}>()

const activeFilter = ref<'all' | 'met' | 'not_met' | 'needs_review'>('all')
const searchQuery = ref('')
const activeSort = ref<'requirement' | 'confidence-asc' | 'confidence-desc'>('requirement')

// Add requirement form state
const showAddForm = ref(false)
const addReqText = ref('')
const addReqRef = ref('')
const addFormTextareaRef = ref<HTMLTextAreaElement>()

// Modal state
const searchModalOpen = ref(false)
const searchModalReqNumber = ref(0)
const searchModalReqText = ref('')

const filteredResults = computed(() => {
  let filtered = props.results as AuditResult[]
  if (activeFilter.value !== 'all') {
    filtered = filtered.filter((r) => r.status === activeFilter.value)
  }
  const q = searchQuery.value.trim().toLowerCase()
  if (q) {
    filtered = filtered.filter((r) =>
      r.requirement.text.toLowerCase().includes(q) ||
      r.auditorNotes.toLowerCase().includes(q) ||
      r.evidence?.policyId.toLowerCase().includes(q) ||
      r.evidence?.policyTitle.toLowerCase().includes(q),
    )
  }

  const sorted = [...filtered]
  if (activeSort.value === 'confidence-asc') {
    sorted.sort((a, b) => a.confidence - b.confidence || a.requirement.number - b.requirement.number)
  } else if (activeSort.value === 'confidence-desc') {
    sorted.sort((a, b) => b.confidence - a.confidence || a.requirement.number - b.requirement.number)
  } else {
    sorted.sort((a, b) => a.requirement.number - b.requirement.number)
  }
  return sorted
})

const filterCounts = computed(() => ({
  all: props.results.length,
  met: props.results.filter((r) => r.status === 'met').length,
  not_met: props.results.filter((r) => r.status === 'not_met').length,
  needs_review: props.results.filter((r) => r.status === 'needs_review').length,
}))

function filterLabel(filter: string): string {
  const labels: Record<string, string> = {
    all: 'All',
    met: 'Met',
    not_met: 'Not Met',
    needs_review: 'Review',
  }
  return labels[filter] ?? filter
}

const canExport = computed(() => !props.isProcessing && props.results.length > 0)

function handleExportCsv() {
  // Safe cast: serializeAuditCsv only reads data, never mutates
  const csv = serializeAuditCsv(props.results as AuditResult[], props.documentTitle)
  const date = new Date().toISOString().slice(0, 10)
  const safeName = sanitizeFilename(props.documentTitle || 'audit')
  downloadCsv(csv, `${safeName}-audit-${date}.csv`)
}

function openSearchModal(reqNumber: number, reqText: string) {
  searchModalReqNumber.value = reqNumber
  searchModalReqText.value = reqText
  searchModalOpen.value = true
}

function handleAddRequirement() {
  const text = addReqText.value.trim()
  if (!text) return
  emit('add-requirement', text, addReqRef.value.trim() || null)
  addReqText.value = ''
  addReqRef.value = ''
  showAddForm.value = false
  activeFilter.value = 'all'
}

function cancelAddForm() {
  showAddForm.value = false
  addReqText.value = ''
  addReqRef.value = ''
}

watch(showAddForm, (open) => {
  if (open) nextTick(() => addFormTextareaRef.value?.focus())
})

function handleAttachEvidence(evidence: Evidence) {
  emit('update-evidence', searchModalReqNumber.value, evidence)
  searchModalOpen.value = false
}
</script>

<template>
  <div class="mx-auto max-w-4xl p-4 sm:p-6">
    <!-- Header -->
    <div class="flex items-center justify-between">
      <div>
        <h1 class="text-2xl font-bold text-gray-900">
          {{ documentTitle || 'Audit Results' }}
        </h1>
        <p class="mt-0.5 text-sm text-gray-500">
          {{ progress.total }} requirements
          <span v-if="!isProcessing"> &middot; Processed {{ new Date().toLocaleDateString() }}</span>
        </p>
      </div>
      <div class="flex items-center gap-2">
        <button
          @click="showAddForm = !showAddForm"
          :disabled="isProcessing"
          :class="cn(
            'inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-1 focus-visible:outline-none',
            isProcessing
              ? 'bg-primary-300 text-white cursor-not-allowed'
              : 'bg-primary-500 text-white hover:bg-primary-600'
          )"
          :aria-expanded="showAddForm"
          aria-controls="add-requirement-form"
        >
          <svg class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <path stroke-linecap="round" stroke-linejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
          </svg>
          Add
        </button>
        <button
          @click="handleExportCsv"
          :disabled="!canExport"
          :class="cn(
            'inline-flex items-center gap-1.5 rounded-lg border px-4 py-2 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-1 focus-visible:outline-none',
            canExport
              ? 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50'
              : 'border-gray-200 bg-gray-50 text-gray-400 cursor-not-allowed'
          )"
          aria-label="Export audit results as CSV"
        >
          <svg class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <path stroke-linecap="round" stroke-linejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3" />
          </svg>
          Export CSV
        </button>
        <button
          @click="$emit('new-audit')"
          class="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-1 focus-visible:outline-none"
        >
          Upload New
        </button>
      </div>
    </div>

    <!-- Progress Bar -->
    <div v-if="isProcessing" class="mt-4">
      <div class="flex justify-between text-xs text-gray-500 mb-1">
        <span>Analyzing requirements...</span>
        <span>{{ progress.completed }}/{{ progress.total }}</span>
      </div>
      <div class="h-2 w-full rounded-full bg-gray-200 overflow-hidden">
        <div
          class="h-full rounded-full bg-primary-500 transition-all duration-500 ease-out"
          :style="{ width: progress.total ? `${(progress.completed / progress.total) * 100}%` : '0%' }"
        />
      </div>
    </div>

    <!-- Add Requirement Form -->
    <div
      v-if="showAddForm"
      id="add-requirement-form"
      class="mt-4 rounded-lg border border-primary-200 bg-primary-50/50 p-4"
      role="region"
      aria-label="Add a new requirement"
    >
      <div class="space-y-3">
        <div>
          <label for="add-req-text" class="block text-xs font-medium text-gray-700 mb-1">
            Requirement Text
          </label>
          <textarea
            id="add-req-text"
            ref="addFormTextareaRef"
            v-model="addReqText"
            rows="3"
            placeholder="Enter the requirement text..."
            class="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 placeholder:text-gray-400 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500 resize-y"
            @keydown.escape="cancelAddForm"
            @keydown.meta.enter="handleAddRequirement"
            @keydown.ctrl.enter="handleAddRequirement"
          />
        </div>
        <div>
          <label for="add-req-ref" class="block text-xs font-medium text-gray-700 mb-1">
            Reference Section <span class="text-xs text-gray-400 font-normal">(optional)</span>
          </label>
          <input
            id="add-req-ref"
            v-model="addReqRef"
            type="text"
            placeholder="e.g. APL 25-008, page 1"
            class="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 placeholder:text-gray-400 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
            @keydown.escape="cancelAddForm"
            @keydown.enter="handleAddRequirement"
          />
        </div>
        <div class="flex items-center justify-end gap-2">
          <button
            @click="cancelAddForm"
            class="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-1 focus-visible:outline-none"
          >Cancel</button>
          <button
            @click="handleAddRequirement"
            :disabled="!addReqText.trim()"
            :class="cn(
              'rounded-lg px-4 py-2 text-sm font-semibold text-white transition-colors focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-1 focus-visible:outline-none',
              addReqText.trim()
                ? 'bg-primary-500 hover:bg-primary-600'
                : 'bg-primary-300 cursor-not-allowed'
            )"
          >Add Requirement</button>
        </div>
      </div>
    </div>

    <!-- Warnings -->
    <div
      v-if="warnings.length > 0"
      class="mt-4 rounded-lg border border-warning-200 bg-warning-50 px-4 py-3"
      role="alert"
    >
      <p v-for="(warning, i) in warnings" :key="i" class="text-sm text-warning-700">
        {{ warning.message }}
      </p>
    </div>

    <!-- Summary Cards -->
    <div v-if="summary" class="mt-6 grid grid-cols-2 sm:grid-cols-4 gap-3">
      <div class="rounded-lg border border-success-200 bg-success-50 p-4">
        <p class="text-xs font-medium text-success-600">Met</p>
        <p class="text-2xl font-bold text-success-700">{{ summary.met }}</p>
      </div>
      <div class="rounded-lg border border-error-200 bg-error-50 p-4">
        <p class="text-xs font-medium text-error-600">Not Met</p>
        <p class="text-2xl font-bold text-error-700">{{ summary.notMet }}</p>
      </div>
      <div class="rounded-lg border border-warning-200 bg-warning-50 p-4">
        <p class="text-xs font-medium text-warning-600">Needs Review</p>
        <p class="text-2xl font-bold text-warning-700">{{ summary.needsReview }}</p>
      </div>
      <div class="rounded-lg border border-gray-200 bg-white p-4">
        <p class="text-xs font-medium text-gray-500">Total</p>
        <p class="text-2xl font-bold text-gray-900">{{ summary.totalRequirements }}</p>
      </div>
    </div>

    <!-- Filter & Sort Controls -->
    <div class="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <!-- Filter Tabs -->
      <nav class="inline-flex p-1 gap-1 bg-gray-100 rounded-lg">
        <button
          v-for="filter in (['all', 'met', 'not_met', 'needs_review'] as const)"
          :key="filter"
          @click="activeFilter = filter"
          :aria-pressed="activeFilter === filter"
          :class="cn(
            'px-3 py-1.5 text-xs font-medium rounded-md transition-colors focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-1 focus-visible:outline-none',
            activeFilter === filter
              ? 'bg-white text-gray-900 shadow-sm'
              : 'text-gray-600 hover:text-gray-900'
          )"
        >
          {{ filterLabel(filter) }}
          <span class="ml-1 text-gray-400">{{ filterCounts[filter] }}</span>
        </button>
      </nav>

      <!-- Sort Control -->
      <div class="flex items-center gap-1.5" role="toolbar" aria-label="Sort order">
        <span class="text-xs text-gray-400 font-medium">Sort:</span>
        <div class="inline-flex p-1 gap-1 bg-gray-100 rounded-lg">
          <button
            v-for="sort in (['requirement', 'confidence-asc', 'confidence-desc'] as const)"
            :key="sort"
            :aria-pressed="activeSort === sort"
            @click="activeSort = sort"
            :class="cn(
              'px-2.5 py-1 text-xs font-medium rounded-md transition-colors focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-1 focus-visible:outline-none',
              activeSort === sort
                ? 'bg-white text-gray-900 shadow-sm'
                : 'text-gray-500 hover:text-gray-700'
            )"
          >
            {{ sort === 'requirement' ? 'Req #' : sort === 'confidence-asc' ? 'Confidence \u2191' : 'Confidence \u2193' }}
          </button>
        </div>
      </div>
    </div>

    <!-- Search Bar -->
    <div class="mt-4 relative">
      <svg class="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400 pointer-events-none" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
        <path stroke-linecap="round" stroke-linejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z" />
      </svg>
      <input
        v-model="searchQuery"
        type="text"
        placeholder="Search requirements, evidence, notes..."
        class="w-full rounded-lg border border-gray-300 py-2 pl-10 pr-10 text-sm text-gray-900 placeholder:text-gray-400 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
        aria-label="Search audit results"
      />
      <button
        v-if="searchQuery"
        @click="searchQuery = ''"
        class="absolute right-3 top-1/2 -translate-y-1/2 p-0.5 text-gray-400 hover:text-gray-600 transition-colors"
        aria-label="Clear search"
      >
        <svg class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path stroke-linecap="round" stroke-linejoin="round" d="M6 18 18 6M6 6l12 12" />
        </svg>
      </button>
    </div>

    <!-- Results List -->
    <TransitionGroup
      tag="div"
      class="mt-4 space-y-3 relative"
      enter-from-class="opacity-0 translate-y-4"
      enter-active-class="transition-all duration-300 ease-out"
      enter-to-class="opacity-100 translate-y-0"
      leave-from-class="opacity-100 translate-y-0"
      leave-active-class="transition-all duration-200 ease-in absolute w-full"
      leave-to-class="opacity-0 -translate-y-4"
      move-class="transition-transform duration-300 ease-in-out"
    >
      <RequirementCard
        v-for="result in filteredResults"
        :key="result.requirement.number"
        :result="result"
        :is-retrying="retryingRequirements.has(result.requirement.number)"
        :is-processing="isProcessing"
        @retry="$emit('retry-requirement', result.requirement.number)"
        @update-status="(s) => $emit('update-status', result.requirement.number, s)"
        @open-search="openSearchModal(result.requirement.number, result.requirement.text)"
        @edit-requirement="(text, ref) => $emit('edit-requirement', result.requirement.number, text, ref)"
        @delete-requirement="$emit('delete-requirement', result.requirement.number)"
        @update-explanation="(exp) => $emit('update-explanation', result.requirement.number, exp)"
      />
    </TransitionGroup>

    <!-- Empty state -->
    <p
      v-if="filteredResults.length === 0 && results.length > 0"
      class="mt-8 text-center text-sm text-gray-500"
    >
      <template v-if="searchQuery.trim()">
        No results match "{{ searchQuery }}".
        <button @click="searchQuery = ''" class="text-primary-600 hover:text-primary-700 underline">Clear search</button>
      </template>
      <template v-else>
        No requirements match the selected filter.
      </template>
    </p>

    <!-- Evidence Search Modal -->
    <EvidenceSearchModal
      :is-open="searchModalOpen"
      :requirement-number="searchModalReqNumber"
      :requirement-text="searchModalReqText"
      @close="searchModalOpen = false"
      @attach="handleAttachEvidence"
    />
  </div>
</template>
