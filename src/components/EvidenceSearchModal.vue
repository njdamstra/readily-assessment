<script setup lang="ts">
import { ref, watch, nextTick, onBeforeUnmount } from 'vue'
import type { Evidence, CorpusSearchResult } from '@/types/audit'
import { cn } from '@/utils/cn'

const props = defineProps<{
  isOpen: boolean
  requirementNumber: number
  requirementText: string
}>()

const emit = defineEmits<{
  close: []
  attach: [evidence: Evidence]
}>()

const searchQuery = ref('')
const searchResults = ref<CorpusSearchResult[]>([])
const isSearching = ref(false)
const searchError = ref<string | null>(null)
const selectedResult = ref<CorpusSearchResult | null>(null)
const explanation = ref('')
const hasSearched = ref(false)
const searchInputRef = ref<HTMLInputElement>()

watch(() => props.isOpen, (open) => {
  if (open) {
    nextTick(() => searchInputRef.value?.focus())
    document.body.style.overflow = 'hidden'
  } else {
    document.body.style.overflow = ''
  }
})

onBeforeUnmount(() => {
  document.body.style.overflow = ''
})

async function search() {
  const q = searchQuery.value.trim()
  if (!q || isSearching.value) return

  isSearching.value = true
  searchError.value = null
  selectedResult.value = null
  explanation.value = ''

  try {
    const res = await fetch('/api/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: q }),
    })
    if (!res.ok) {
      const body = await res.json().catch(() => null)
      throw new Error(body?.error || `Search failed (${res.status})`)
    }
    const data = await res.json()
    searchResults.value = data.results ?? []
    hasSearched.value = true
  } catch (e) {
    searchError.value = e instanceof Error ? e.message : 'Search failed'
    searchResults.value = []
  } finally {
    isSearching.value = false
  }
}

function selectResult(match: CorpusSearchResult) {
  if (selectedResult.value === match) {
    selectedResult.value = null
    explanation.value = ''
  } else {
    selectedResult.value = match
    explanation.value = ''
  }
}

function handleAttach() {
  if (!selectedResult.value || !explanation.value.trim()) return

  const evidence: Evidence = {
    policyId: selectedResult.value.docId,
    policyTitle: selectedResult.value.title,
    pageNumber: selectedResult.value.page,
    quotedExcerpt: selectedResult.value.text,
    relevanceExplanation: explanation.value.trim(),
  }
  emit('attach', evidence)
}

function handleClose() {
  searchQuery.value = ''
  searchResults.value = []
  searchError.value = null
  selectedResult.value = null
  explanation.value = ''
  hasSearched.value = false
  emit('close')
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="isOpen"
      class="fixed inset-0 z-50 flex items-center justify-center p-4"
      @keydown.escape="handleClose"
    >
      <!-- Backdrop -->
      <div
        class="absolute inset-0 bg-gray-900/50 backdrop-blur-sm"
        @click="handleClose"
        aria-hidden="true"
      />

      <!-- Modal Panel -->
      <div
        role="dialog"
        aria-modal="true"
        :aria-label="`Search evidence for requirement #${requirementNumber}`"
        class="relative z-10 flex max-h-[85vh] w-full max-w-2xl flex-col rounded-xl border border-gray-200 bg-white shadow-xl"
      >
        <!-- Header -->
        <div class="flex items-center justify-between border-b border-gray-100 px-6 py-4">
          <div>
            <h2 class="text-base font-semibold text-gray-900">Search Evidence</h2>
            <p class="mt-0.5 text-xs text-gray-500">Requirement #{{ requirementNumber }}</p>
          </div>
          <button
            @click="handleClose"
            class="p-1 text-gray-400 hover:text-gray-600 transition-colors"
            aria-label="Close search modal"
          >
            <svg class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
              <path stroke-linecap="round" stroke-linejoin="round" d="M6 18 18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <!-- Requirement Context -->
        <div class="border-b border-gray-100 px-6 py-3">
          <p class="text-xs text-gray-600 leading-relaxed line-clamp-2">{{ requirementText }}</p>
        </div>

        <!-- Search Input -->
        <div class="px-6 py-4">
          <div class="relative">
            <svg class="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400 pointer-events-none" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
              <path stroke-linecap="round" stroke-linejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z" />
            </svg>
            <input
              ref="searchInputRef"
              v-model="searchQuery"
              @keydown.enter="search"
              type="text"
              placeholder="Search policy corpus..."
              class="w-full rounded-lg border border-gray-300 py-2 pl-10 pr-4 text-sm text-gray-900 placeholder:text-gray-400 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
            />
          </div>
          <button
            @click="search"
            :disabled="isSearching || !searchQuery.trim()"
            class="mt-2 w-full rounded-lg bg-primary-500 px-4 py-2 text-sm font-semibold text-white hover:bg-primary-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            <span v-if="isSearching" class="inline-flex items-center gap-2">
              <svg class="h-4 w-4 animate-spin" fill="none" viewBox="0 0 24 24">
                <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4" />
                <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
              </svg>
              Searching...
            </span>
            <span v-else>Search</span>
          </button>
        </div>

        <!-- Error -->
        <div v-if="searchError" class="mx-6 mb-3 rounded-lg border border-error-200 bg-error-50 px-4 py-2">
          <p class="text-xs text-error-700">{{ searchError }}</p>
        </div>

        <!-- Results List -->
        <div class="flex-1 overflow-y-auto px-6 pb-4">
          <p v-if="searchResults.length === 0 && !isSearching && !hasSearched" class="py-8 text-center text-sm text-gray-500">
            Enter a query to search the policy corpus.
          </p>

          <p v-if="searchResults.length === 0 && !isSearching && hasSearched && !searchError" class="py-8 text-center text-sm text-gray-500">
            No matching policies found. Try different search terms.
          </p>

          <div class="space-y-2">
            <button
              v-for="(match, i) in searchResults"
              :key="`${match.docId}-${match.page}-${i}`"
              @click="selectResult(match)"
              :class="cn(
                'w-full rounded-lg border p-3 text-left transition-colors',
                selectedResult === match
                  ? 'border-primary-500 bg-primary-50 ring-1 ring-primary-500'
                  : 'border-gray-200 hover:border-gray-300 hover:bg-gray-50'
              )"
              :aria-pressed="selectedResult === match"
            >
              <div class="flex items-center justify-between">
                <span class="text-xs font-medium text-gray-900">{{ match.title }}</span>
                <span class="text-xs text-gray-400">{{ match.score?.toFixed(1) ?? '—' }}</span>
              </div>
              <p class="text-xs text-gray-500">{{ match.docId }} — Page {{ match.page }}</p>
              <p class="mt-1 text-xs text-gray-600 leading-relaxed line-clamp-3">{{ match.text }}</p>
            </button>
          </div>
        </div>

        <!-- Attach Section -->
        <div v-if="selectedResult" class="border-t border-gray-100 px-6 py-4 space-y-3">
          <label for="evidence-explanation" class="block text-xs font-medium text-gray-700">
            Relevance Explanation
          </label>
          <textarea
            id="evidence-explanation"
            v-model="explanation"
            rows="2"
            placeholder="Explain how this evidence relates to the requirement..."
            class="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 placeholder:text-gray-400 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500 resize-none"
          />
          <button
            @click="handleAttach"
            :disabled="!explanation.trim()"
            class="w-full rounded-lg bg-primary-500 px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            Attach as Primary Evidence
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
