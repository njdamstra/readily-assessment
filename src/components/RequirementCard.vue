<script setup lang="ts">
import { ref, computed, nextTick, watch, onBeforeUnmount, type DeepReadonly } from 'vue'
import type { AuditResult } from '@/types/audit'
import { cn } from '@/utils/cn'

const props = defineProps<{
  result: AuditResult | DeepReadonly<AuditResult>
  isRetrying: boolean
  isProcessing: boolean
}>()

const emit = defineEmits<{
  retry: []
  'update-status': [status: 'met' | 'not_met' | 'needs_review']
  'open-search': []
  'edit-requirement': [text: string, referenceSection: string | null]
  'delete-requirement': []
  'update-explanation': [explanation: string]
}>()

const isExpanded = ref(false)
const isStatusDropdownOpen = ref(false)
const statusDropdownRef = ref<HTMLDivElement>()

// Edit requirement state
const isEditingRequirement = ref(false)
const editText = ref('')
const editReferenceSection = ref('')
const editTextareaRef = ref<HTMLTextAreaElement>()

// Delete confirmation state
const isConfirmingDelete = ref(false)

// Relevance explanation edit state
const isEditingExplanation = ref(false)
const editExplanationText = ref('')
const explanationTextareaRef = ref<HTMLTextAreaElement>()

const isEditing = computed(() => isEditingRequirement.value || isConfirmingDelete.value)

const statusConfig = {
  met: {
    label: 'Met',
    badge: 'bg-success-100 text-success-700',
    border: 'border-success-200',
    dot: 'bg-success-500',
  },
  not_met: {
    label: 'Not Met',
    badge: 'bg-error-100 text-error-700',
    border: 'border-error-200',
    dot: 'bg-error-500',
  },
  needs_review: {
    label: 'Needs Review',
    badge: 'bg-warning-100 text-warning-700',
    border: 'border-warning-200',
    dot: 'bg-warning-500',
  },
} as const

function confidenceColor(confidence: number): string {
  if (confidence >= 0.9) return 'text-success-600'
  if (confidence >= 0.7) return 'text-warning-600'
  return 'text-error-600'
}

function handleClickOutside(e: MouseEvent) {
  if (
    statusDropdownRef.value &&
    e.target instanceof Node &&
    !statusDropdownRef.value.contains(e.target)
  ) {
    isStatusDropdownOpen.value = false
  }
}

function startEditRequirement() {
  editText.value = props.result.requirement.text
  editReferenceSection.value = props.result.requirement.referenceSection ?? ''
  isEditingRequirement.value = true
  nextTick(() => editTextareaRef.value?.focus())
}

function saveEditRequirement() {
  const trimmed = editText.value.trim()
  if (!trimmed) return
  emit('edit-requirement', trimmed, editReferenceSection.value.trim() || null)
  isEditingRequirement.value = false
}

function cancelEditRequirement() {
  isEditingRequirement.value = false
}

function confirmDelete() {
  emit('delete-requirement')
  isConfirmingDelete.value = false
}

function startEditExplanation() {
  editExplanationText.value = (props.result as AuditResult).evidence?.relevanceExplanation ?? ''
  isEditingExplanation.value = true
  nextTick(() => explanationTextareaRef.value?.focus())
}

function saveExplanation() {
  const trimmed = editExplanationText.value.trim()
  if (!trimmed) return
  emit('update-explanation', trimmed)
  isEditingExplanation.value = false
}

watch(isStatusDropdownOpen, (open) => {
  if (open) {
    document.addEventListener('click', handleClickOutside)
  } else {
    document.removeEventListener('click', handleClickOutside)
  }
})

onBeforeUnmount(() => document.removeEventListener('click', handleClickOutside))
</script>

<template>
  <div :class="cn(
    'rounded-lg border bg-white transition-colors',
    isEditingRequirement ? 'border-primary-300 ring-1 ring-primary-200' : statusConfig[result.status].border
  )">
    <!-- Header Row -->
    <div class="flex items-center gap-3 px-4 py-3">
      <span class="text-xs font-mono text-gray-400">#{{ result.requirement.number }}</span>

      <!-- Status Dropdown -->
      <div ref="statusDropdownRef" class="relative">
        <button
          @click="isStatusDropdownOpen = !isStatusDropdownOpen"
          :class="cn(
            'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium cursor-pointer transition-colors',
            statusConfig[result.status].badge
          )"
          :aria-expanded="isStatusDropdownOpen"
          aria-haspopup="listbox"
          aria-label="Change compliance status"
        >
          {{ statusConfig[result.status].label }}
          <svg class="h-3 w-3 opacity-50" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
            <path stroke-linecap="round" stroke-linejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" />
          </svg>
        </button>

        <div
          v-if="isStatusDropdownOpen"
          role="listbox"
          aria-label="Select compliance status"
          class="absolute left-0 top-full z-10 mt-1 w-36 rounded-lg border border-gray-200 bg-white py-1 shadow-lg"
        >
          <button
            v-for="statusOption in (['met', 'not_met', 'needs_review'] as const)"
            :key="statusOption"
            role="option"
            :aria-selected="result.status === statusOption"
            @click="emit('update-status', statusOption); isStatusDropdownOpen = false"
            :class="cn(
              'flex w-full items-center gap-2 px-3 py-1.5 text-xs transition-colors',
              result.status === statusOption
                ? 'bg-gray-50 font-medium text-gray-900'
                : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'
            )"
          >
            <span :class="cn('h-2 w-2 rounded-full', statusConfig[statusOption].dot)" />
            {{ statusConfig[statusOption].label }}
          </button>
        </div>
      </div>

      <span :class="cn('ml-auto text-xs font-medium', confidenceColor(result.confidence))">
        {{ Math.round(result.confidence * 100) }}%
      </span>

      <!-- Retry Button -->
      <button
        @click="emit('retry')"
        :disabled="isRetrying || isProcessing || isEditing"
        class="p-1 text-gray-400 hover:text-primary-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        :aria-label="isRetrying ? 'Re-analyzing requirement' : 'Re-analyze this requirement'"
      >
        <svg v-if="isRetrying" class="h-4 w-4 animate-spin" fill="none" viewBox="0 0 24 24">
          <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4" />
          <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
        </svg>
        <svg v-else class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
          <path stroke-linecap="round" stroke-linejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0 3.181 3.183a8.25 8.25 0 0 0 13.803-3.7M4.031 9.865a8.25 8.25 0 0 1 13.803-3.7l3.181 3.182M2.985 19.644l3.182-3.182" />
        </svg>
      </button>

      <!-- Search Evidence Button -->
      <button
        @click="emit('open-search')"
        :disabled="isEditing"
        class="p-1 text-gray-400 hover:text-primary-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        aria-label="Search for evidence"
      >
        <svg class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
          <path stroke-linecap="round" stroke-linejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z" />
        </svg>
      </button>

      <!-- Edit Requirement -->
      <button
        v-if="!isEditingRequirement"
        @click="startEditRequirement"
        :disabled="isProcessing || isRetrying || isConfirmingDelete"
        class="p-1 text-gray-400 hover:text-primary-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-1 focus-visible:outline-none"
        aria-label="Edit requirement text"
      >
        <svg class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path stroke-linecap="round" stroke-linejoin="round" d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L10.582 16.07a4.5 4.5 0 0 1-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 0 1 1.13-1.897l8.932-8.931Zm0 0L19.5 7.125M18 14v4.75A2.25 2.25 0 0 1 15.75 21H5.25A2.25 2.25 0 0 1 3 18.75V8.25A2.25 2.25 0 0 1 5.25 6H10" />
        </svg>
      </button>

      <!-- Delete Requirement -->
      <template v-if="!isConfirmingDelete">
        <button
          @click="isConfirmingDelete = true"
          :disabled="isProcessing || isRetrying || isEditingRequirement"
          class="p-1 text-gray-400 hover:text-error-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-1 focus-visible:outline-none"
          aria-label="Delete requirement"
        >
          <svg class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <path stroke-linecap="round" stroke-linejoin="round" d="m14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0" />
          </svg>
        </button>
      </template>
      <template v-else>
        <span class="inline-flex items-center gap-1 text-xs text-error-600 font-medium">
          Delete?
          <button
            @click="confirmDelete"
            class="px-1.5 py-0.5 rounded text-xs font-medium text-error-700 hover:bg-error-100 transition-colors focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-1 focus-visible:outline-none"
            aria-label="Confirm delete requirement"
          >Yes</button>
          <button
            @click="isConfirmingDelete = false"
            class="px-1.5 py-0.5 rounded text-xs font-medium text-gray-500 hover:bg-gray-100 transition-colors focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-1 focus-visible:outline-none"
            aria-label="Cancel delete"
          >No</button>
        </span>
      </template>

      <!-- Expand Chevron -->
      <button
        v-if="result.evidence || result.auditorNotes || result.alternateEvidence.length > 0"
        @click="isExpanded = !isExpanded"
        class="p-1 text-gray-400 hover:text-gray-600 transition-colors"
        :aria-expanded="isExpanded"
        aria-label="Toggle evidence details"
      >
        <svg
          :class="cn('h-4 w-4 transition-transform', isExpanded && 'rotate-180')"
          fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"
        >
          <path stroke-linecap="round" stroke-linejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" />
        </svg>
      </button>
    </div>

    <!-- Requirement Text -->
    <template v-if="isEditingRequirement">
      <div class="px-4 pb-3 space-y-2">
        <textarea
          ref="editTextareaRef"
          v-model="editText"
          rows="3"
          class="w-full rounded-lg border border-primary-300 bg-primary-50/30 px-3 py-2 text-sm text-gray-700 leading-relaxed resize-y min-h-[4.5rem] max-h-48 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
          @keydown.escape="cancelEditRequirement"
          @keydown.meta.enter="saveEditRequirement"
          @keydown.ctrl.enter="saveEditRequirement"
        />
        <div class="flex items-center gap-2">
          <label class="text-xs text-gray-500 whitespace-nowrap">Ref:</label>
          <input
            v-model="editReferenceSection"
            type="text"
            placeholder="e.g. APL 25-008, page 1"
            class="flex-1 rounded border border-gray-300 px-2 py-1 text-xs text-gray-700 placeholder:text-gray-400 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
            @keydown.escape="cancelEditRequirement"
            @keydown.meta.enter="saveEditRequirement"
            @keydown.ctrl.enter="saveEditRequirement"
          />
        </div>
        <div class="flex items-center gap-2">
          <button
            @click="saveEditRequirement"
            :disabled="!editText.trim()"
            class="rounded-md bg-primary-500 px-3 py-1 text-xs font-medium text-white hover:bg-primary-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-1 focus-visible:outline-none"
            aria-label="Save requirement changes"
          >Save</button>
          <button
            @click="cancelEditRequirement"
            class="rounded-md px-3 py-1 text-xs font-medium text-gray-500 hover:bg-gray-100 transition-colors focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-1 focus-visible:outline-none"
            aria-label="Cancel editing"
          >Cancel</button>
          <span class="ml-auto text-xs text-gray-400">Ctrl+Enter to save</span>
        </div>
      </div>
    </template>
    <template v-else>
      <p class="px-4 pb-3 text-sm text-gray-700 leading-relaxed">
        {{ result.requirement.text }}
      </p>
    </template>

    <!-- Expandable Evidence Section -->
    <div :class="cn(
      'grid transition-all duration-300 ease-in-out',
      isExpanded ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
    )">
      <div class="overflow-hidden">
        <div class="border-t border-gray-100 px-4 py-3 space-y-3">
          <!-- Primary Evidence -->
          <template v-if="result.evidence">
            <div class="text-xs">
              <span class="font-medium text-gray-900">{{ result.evidence.policyId }}</span>
              <span class="text-gray-500">
                — {{ result.evidence.policyTitle }}, Page {{ result.evidence.pageNumber }}
              </span>
            </div>
            <blockquote class="border-l-2 border-primary-300 pl-3 text-xs text-gray-600 italic leading-relaxed">
              "{{ result.evidence.quotedExcerpt }}"
            </blockquote>
            <!-- Editable Relevance Explanation -->
            <template v-if="isEditingExplanation">
              <div class="space-y-1.5">
                <textarea
                  ref="explanationTextareaRef"
                  v-model="editExplanationText"
                  rows="2"
                  class="w-full rounded border border-primary-300 bg-primary-50/30 px-2 py-1.5 text-xs text-gray-600 leading-relaxed resize-y min-h-[2.5rem] max-h-32 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
                  @keydown.escape="isEditingExplanation = false"
                  @keydown.meta.enter="saveExplanation"
                  @keydown.ctrl.enter="saveExplanation"
                />
                <div class="flex items-center gap-2">
                  <button
                    @click="saveExplanation"
                    :disabled="!editExplanationText.trim()"
                    class="rounded bg-primary-500 px-2 py-0.5 text-xs font-medium text-white hover:bg-primary-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-1 focus-visible:outline-none"
                    aria-label="Save relevance explanation"
                  >Save</button>
                  <button
                    @click="isEditingExplanation = false"
                    class="rounded px-2 py-0.5 text-xs font-medium text-gray-500 hover:bg-gray-100 transition-colors focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-1 focus-visible:outline-none"
                    aria-label="Cancel relevance edit"
                  >Cancel</button>
                </div>
              </div>
            </template>
            <template v-else>
              <div class="group/explanation flex items-start gap-1">
                <p class="text-xs text-gray-500 flex-1">{{ result.evidence.relevanceExplanation }}</p>
                <button
                  @click="startEditExplanation"
                  class="shrink-0 p-0.5 text-gray-300 opacity-0 group-hover/explanation:opacity-100 hover:text-primary-600 transition-all focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-1 focus-visible:outline-none"
                  aria-label="Edit relevance explanation"
                >
                  <svg class="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
                    <path stroke-linecap="round" stroke-linejoin="round" d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L10.582 16.07a4.5 4.5 0 0 1-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 0 1 1.13-1.897l8.932-8.931Zm0 0L19.5 7.125M18 14v4.75A2.25 2.25 0 0 1 15.75 21H5.25A2.25 2.25 0 0 1 3 18.75V8.25A2.25 2.25 0 0 1 5.25 6H10" />
                  </svg>
                </button>
              </div>
            </template>
          </template>

          <!-- No Evidence -->
          <p v-else class="text-xs text-gray-500 italic">No matching policy evidence found.</p>

          <!-- Alternate Evidence -->
          <template v-if="result.alternateEvidence.length > 0">
            <p class="text-xs font-medium text-gray-500 mt-2">Alternate Evidence</p>
            <div
              v-for="(alt, i) in result.alternateEvidence"
              :key="i"
              class="rounded border border-dashed border-gray-200 p-2 text-xs"
            >
              <span class="font-medium text-gray-700">{{ alt.policyId }}</span>
              <span class="text-gray-500"> — Page {{ alt.pageNumber }}</span>
              <p class="mt-1 text-gray-500">{{ alt.relevanceExplanation }}</p>
            </div>
          </template>

          <!-- Auditor Notes -->
          <p v-if="result.auditorNotes" class="text-xs italic text-gray-500 mt-2">
            {{ result.auditorNotes }}
          </p>
        </div>
      </div>
    </div>
  </div>
</template>
