<script setup lang="ts">
import { ref, watch } from 'vue'
import { cn } from '@/utils/cn'
import type { AuditPhase, ExtractionProgress } from '@/types/audit'

const props = defineProps<{
  isProcessing: boolean
  error: string | null
  phase: AuditPhase
  extractionProgress: ExtractionProgress
}>()

const emit = defineEmits<{
  upload: [file: File]
}>()

type Status = 'idle' | 'dragover' | 'selected' | 'processing' | 'error'
const status = ref<Status>('idle')
const selectedFile = ref<File | null>(null)
const validationError = ref('')
const fileInputRef = ref<HTMLInputElement>()

const MAX_FILE_SIZE = 10 * 1024 * 1024

watch(() => props.isProcessing, (val) => {
  if (val) status.value = 'processing'
})

watch(() => props.error, (val) => {
  if (val) {
    status.value = 'error'
    validationError.value = val
  }
})

function validateFile(file: File): string | null {
  if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
    return 'Only PDF files are accepted'
  }
  if (file.size > MAX_FILE_SIZE) {
    return `File too large (${formatSize(file.size)}). Maximum is 10 MB.`
  }
  return null
}

function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function handleFile(file: File) {
  const err = validateFile(file)
  if (err) {
    status.value = 'error'
    validationError.value = err
    return
  }
  selectedFile.value = file
  status.value = 'selected'
}

function onDrop(e: DragEvent) {
  e.preventDefault()
  status.value = 'idle'
  const file = e.dataTransfer?.files[0]
  if (file) handleFile(file)
}

function onDragover(e: DragEvent) {
  e.preventDefault()
  status.value = 'dragover'
}

function onDragleave() {
  status.value = 'idle'
}

function triggerInput() {
  if (status.value !== 'processing') fileInputRef.value?.click()
}

function onFileChange(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0]
  if (file) handleFile(file)
}

function startAudit() {
  if (!selectedFile.value) return
  status.value = 'processing'
  emit('upload', selectedFile.value)
}

function reset() {
  status.value = 'idle'
  selectedFile.value = null
  validationError.value = ''
}
</script>

<template>
  <div class="flex min-h-screen items-center justify-center p-4">
    <div class="w-full max-w-lg">
      <h1 class="text-3xl font-bold text-center text-gray-900">PolicyAudit</h1>
      <p class="mt-1 text-sm text-center text-gray-500">
        Upload a regulatory document to audit against policy corpus
      </p>

      <!-- Processing State -->
      <div
        v-if="status === 'processing'"
        class="mt-6 flex flex-col items-center gap-3 rounded-xl border border-primary-200 bg-primary-50 p-12"
        aria-live="polite"
      >
        <svg class="h-8 w-8 animate-spin text-primary-500" fill="none" viewBox="0 0 24 24" aria-label="Processing">
          <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4" />
          <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
        </svg>
        <p class="text-sm font-medium text-primary-700">
          {{ phase === 'parsing' ? `Parsing ${selectedFile?.name}...`
           : phase === 'extracting' ? 'Extracting requirements...'
           : `Processing ${selectedFile?.name}...` }}
        </p>
        <div v-if="phase === 'extracting' && extractionProgress.totalPages > 0" class="w-full max-w-xs">
          <div class="flex justify-between text-xs text-primary-600 mb-1">
            <span>Pages processed</span>
            <span>{{ extractionProgress.pagesProcessed }}/{{ extractionProgress.totalPages }}</span>
          </div>
          <div class="h-1.5 w-full rounded-full bg-primary-200 overflow-hidden">
            <div
              class="h-full rounded-full bg-primary-500 transition-all duration-500 ease-out"
              :style="{ width: `${(extractionProgress.pagesProcessed / extractionProgress.totalPages) * 100}%` }"
            />
          </div>
        </div>
      </div>

      <!-- Drop Zone -->
      <div
        v-else
        @drop.prevent="onDrop"
        @dragover.prevent="onDragover"
        @dragleave="onDragleave"
        @click="triggerInput"
        role="button"
        tabindex="0"
        @keydown.enter="triggerInput"
        :class="cn(
          'mt-6 flex flex-col items-center justify-center rounded-xl border-2 border-dashed p-12 transition-colors cursor-pointer',
          status === 'dragover'
            ? 'border-primary-500 bg-primary-50'
            : status === 'error'
              ? 'border-error-400 bg-error-50'
              : status === 'selected'
                ? 'border-primary-300 bg-white'
                : 'border-gray-300 bg-white hover:border-primary-400 hover:bg-primary-50'
        )"
      >
        <!-- Idle / Dragover -->
        <template v-if="status === 'idle' || status === 'dragover'">
          <svg class="h-10 w-10 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.5">
            <path stroke-linecap="round" stroke-linejoin="round" d="M12 16.5V9.75m0 0 3 3m-3-3-3 3M6.75 19.5a4.5 4.5 0 0 1-1.41-8.775 5.25 5.25 0 0 1 10.233-2.33 3 3 0 0 1 3.758 3.848A3.752 3.752 0 0 1 18 19.5H6.75Z" />
          </svg>
          <p class="mt-3 text-sm font-medium text-gray-700">Drag PDF here or click to browse</p>
          <p class="mt-1 text-xs text-gray-500">PDF up to 10 MB</p>
        </template>

        <!-- Selected -->
        <template v-else-if="status === 'selected'">
          <svg class="h-10 w-10 text-primary-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.5">
            <path stroke-linecap="round" stroke-linejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25m2.25 0H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Z" />
          </svg>
          <p class="mt-3 text-sm font-medium text-gray-900">{{ selectedFile?.name }}</p>
          <p class="mt-0.5 text-xs text-gray-500">{{ formatSize(selectedFile?.size ?? 0) }}</p>
          <button
            @click.stop="reset"
            class="mt-2 text-xs text-gray-500 hover:text-error-500 underline"
          >
            Remove
          </button>
        </template>

        <!-- Error -->
        <template v-else-if="status === 'error'">
          <svg class="h-10 w-10 text-error-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.5">
            <path stroke-linecap="round" stroke-linejoin="round" d="m9.75 9.75 4.5 4.5m0-4.5-4.5 4.5M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
          </svg>
          <p class="mt-3 text-sm font-medium text-error-700">{{ validationError }}</p>
        </template>
      </div>

      <!-- Hidden file input -->
      <input
        ref="fileInputRef"
        type="file"
        accept=".pdf"
        class="hidden"
        aria-label="Upload PDF file"
        @change="onFileChange"
      />

      <!-- Action Buttons -->
      <div class="mt-4 flex justify-center">
        <button
          v-if="status === 'selected'"
          @click="startAudit"
          class="rounded-lg bg-primary-500 px-6 py-2.5 text-sm font-semibold text-white hover:bg-primary-600 active:bg-primary-700 transition-colors"
        >
          Start Audit
        </button>
        <button
          v-if="status === 'error'"
          @click="reset"
          class="rounded-lg bg-gray-200 px-6 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-300 transition-colors"
        >
          Try Again
        </button>
      </div>
    </div>
  </div>
</template>
