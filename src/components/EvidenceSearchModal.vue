<script setup lang="ts">
import { ref, computed, watch, nextTick, onBeforeUnmount } from 'vue'
import type { Evidence, CorpusSearchResult } from '@/types/audit'
import { cn } from '@/utils/cn'
import { splitSentences, assembleQuote } from '@/utils/splitSentences'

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

// Sentence selection state
const sentences = ref<string[]>([])
const selectedSentences = ref<boolean[]>([])

const selectedCount = computed(() => selectedSentences.value.filter(Boolean).length)
const hasSelectedSentence = computed(() => selectedSentences.value.some(Boolean))
const assembledQuote = computed(() => assembleQuote(sentences.value, selectedSentences.value))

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
  sentences.value = []
  selectedSentences.value = []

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
    sentences.value = []
    selectedSentences.value = []
  } else {
    selectedResult.value = match
    explanation.value = ''
    const split = splitSentences(match.text)
    sentences.value = split
    selectedSentences.value = split.map(() => true)
  }
}

function deselectResult() {
  selectedResult.value = null
  explanation.value = ''
  sentences.value = []
  selectedSentences.value = []
}

function toggleSentence(index: number) {
  const copy = [...selectedSentences.value]
  copy[index] = !copy[index]
  selectedSentences.value = copy
}

function selectAllSentences() {
  selectedSentences.value = sentences.value.map(() => true)
}

function deselectAllSentences() {
  selectedSentences.value = sentences.value.map(() => false)
}

function handleAttach() {
  if (!selectedResult.value || !explanation.value.trim() || !hasSelectedSentence.value) return

  const evidence: Evidence = {
    policyId: selectedResult.value.docId,
    policyTitle: selectedResult.value.title,
    pageNumber: selectedResult.value.page,
    quotedExcerpt: assembledQuote.value,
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
  sentences.value = []
  selectedSentences.value = []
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
            class="-mr-2 p-2 text-gray-400 hover:text-gray-600 transition-colors focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-1 focus-visible:outline-none rounded-md"
            aria-label="Close search modal"
          >
            <svg class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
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
            <svg class="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400 pointer-events-none" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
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
            class="mt-2 w-full rounded-lg bg-primary-500 px-4 py-2 text-sm font-semibold text-white hover:bg-primary-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-1 focus-visible:outline-none"
          >
            <span v-if="isSearching" class="inline-flex items-center gap-2">
              <svg class="h-4 w-4 animate-spin" fill="none" viewBox="0 0 24 24" aria-hidden="true">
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

        <!-- Results / Sentence Selection Area -->
        <div class="flex-1 overflow-y-auto px-6 pb-4">
          <!-- Empty states (no result selected) -->
          <template v-if="!selectedResult">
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
                class="w-full rounded-lg border border-gray-200 p-3 text-left transition-colors hover:border-gray-300 hover:bg-gray-50 focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-1 focus-visible:outline-none"
              >
                <div class="flex items-center justify-between">
                  <span class="text-xs font-medium text-gray-900">{{ match.title }}</span>
                  <span class="text-xs text-gray-400">{{ match.score?.toFixed(1) ?? '—' }}</span>
                </div>
                <p class="text-xs text-gray-500">{{ match.docId }} — Page {{ match.page }}</p>
                <p class="mt-1 text-xs text-gray-600 leading-relaxed line-clamp-3">{{ match.text }}</p>
              </button>
            </div>
          </template>

          <!-- Selected result + sentence selection -->
          <template v-else>
            <!-- Back to results -->
            <button
              @click="deselectResult"
              class="mb-3 inline-flex items-center gap-1 py-1 text-xs font-medium text-primary-600 hover:text-primary-700 transition-colors focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-1 focus-visible:outline-none rounded-sm"
            >
              <svg class="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
                <path stroke-linecap="round" stroke-linejoin="round" d="M10.5 19.5 3 12m0 0 7.5-7.5M3 12h18" />
              </svg>
              Back to results
            </button>

            <!-- Selected result header -->
            <div class="rounded-lg border border-primary-500 bg-primary-50 p-3">
              <div class="flex items-center justify-between">
                <span class="text-xs font-medium text-gray-900">{{ selectedResult.title }}</span>
                <span class="text-xs text-gray-400">{{ selectedResult.score?.toFixed(1) ?? '—' }}</span>
              </div>
              <p class="text-xs text-gray-500">{{ selectedResult.docId }} — Page {{ selectedResult.page }}</p>
            </div>

            <!-- Sentence Selection (only for multi-sentence chunks) -->
            <div v-if="sentences.length > 1" class="mt-3">
              <!-- Toolbar -->
              <div v-if="sentences.length >= 3" class="flex items-center justify-between mb-2">
                <span class="text-xs text-gray-500">
                  <span class="font-medium text-gray-900">{{ selectedCount }}</span>
                  of {{ sentences.length }} sentences
                </span>
                <div class="flex items-center gap-1">
                  <button
                    @click="selectAllSentences"
                    aria-label="Select all sentences"
                    class="rounded px-2 py-1 text-xs font-medium text-primary-600 hover:text-primary-700 hover:bg-primary-50 transition-colors focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-1 focus-visible:outline-none"
                  >Select all</button>
                  <span class="text-gray-300">|</span>
                  <button
                    @click="deselectAllSentences"
                    aria-label="Clear sentence selection"
                    class="rounded px-2 py-1 text-xs font-medium text-gray-500 hover:text-gray-700 hover:bg-gray-50 transition-colors focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-1 focus-visible:outline-none"
                  >Clear</button>
                </div>
              </div>

              <!-- Sentence list -->
              <div
                role="group"
                aria-label="Select sentences to quote"
                class="space-y-1.5 max-h-[30vh] overflow-y-auto"
              >
                <button
                  v-for="(sentence, i) in sentences"
                  :key="i"
                  role="checkbox"
                  :aria-checked="selectedSentences[i]"
                  @click="toggleSentence(i)"
                  :class="cn(
                    'w-full rounded-md border px-3 py-2 text-left text-xs leading-relaxed transition-colors focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-1 focus-visible:outline-none',
                    selectedSentences[i]
                      ? 'border-primary-200 bg-primary-50 text-gray-800 hover:bg-primary-100'
                      : 'border-gray-200 bg-white text-gray-400 hover:border-gray-300 hover:bg-gray-50'
                  )"
                >
                  <span class="flex items-start gap-2">
                    <!-- Checkmark (selected) -->
                    <svg v-if="selectedSentences[i]" class="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5" aria-hidden="true">
                      <path stroke-linecap="round" stroke-linejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                    </svg>
                    <!-- Empty box (deselected) -->
                    <span v-else class="mt-0.5 h-3.5 w-3.5 shrink-0 rounded-sm border border-gray-300" aria-hidden="true" />
                    <span :class="!selectedSentences[i] && 'line-through decoration-gray-300'">{{ sentence }}</span>
                  </span>
                </button>
              </div>

              <!-- Screen reader live region -->
              <div class="sr-only" aria-live="polite" aria-atomic="true">
                {{ selectedCount }} of {{ sentences.length }} sentences selected
              </div>

              <!-- Quote preview (partial selection only) -->
              <div v-if="hasSelectedSentence && selectedCount < sentences.length" class="mt-2 rounded-lg border border-dashed border-primary-300 bg-primary-50 px-3 py-2">
                <p class="mb-1 text-xs font-medium text-primary-700">Quote preview</p>
                <p class="text-xs text-gray-700 italic leading-relaxed">"{{ assembledQuote }}"</p>
              </div>

              <!-- Empty selection warning -->
              <p v-if="!hasSelectedSentence" class="mt-2 text-xs text-error-600">
                Select at least one sentence to attach evidence.
              </p>
            </div>

            <!-- Single sentence: just show the text -->
            <div v-else class="mt-3">
              <p class="text-xs text-gray-600 leading-relaxed">{{ selectedResult.text }}</p>
            </div>
          </template>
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
            :disabled="!explanation.trim() || !hasSelectedSentence"
            class="w-full rounded-lg bg-primary-500 px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-1 focus-visible:outline-none"
          >
            Attach as Primary Evidence
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
