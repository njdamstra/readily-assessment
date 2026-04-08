# Phase 2: UI/UX + Polish

> **Goal:** Professional, polished interface that demonstrates product intuition. Upload a PDF, see progressive results with exact citations.
> **Scope:** 3 Vue files (App.vue rewrite, UploadView.vue, ResultsView.vue) + 1 new component (RequirementCard.vue).
> **Execution:** One-shot. Build order is linear — App.vue first, then UploadView, then ResultsView + RequirementCard.
>
> **LIGHT MODE ONLY.** Ignore all `dark:` variants in the template snippets below. Do not add any `dark:` classes during implementation. The plan's templates show them for reference but they are NOT in scope.

---

## What's Already Done (Don't Touch)

| File | Status | Notes |
|------|--------|-------|
| `src/composables/useAudit.ts` | NEEDS 1-LINE FIX | `runAudit(file)`, `results`, `requirements`, `progress`, `summary`, `isProcessing`, `error` — all via `shallowRef` with `readonly()` wrappers. **Fix:** add `requirements.value = []` at top of `runAudit` (alongside existing `results.value = []`) to prevent stale state on second audit attempt. |
| `src/types/audit.ts` | DONE | `Requirement`, `Evidence`, `AuditResult`, `AuditSummary` interfaces |
| `src/assets/main.css` | DONE | OKLCH color tokens: `primary-*`, `success-*`, `warning-*`, `error-*`, `gray-*` (50-950 scale) + semantic tokens |
| `src/utils/cn.ts` | DONE | `clsx` + `tailwind-merge` class merger — use for ALL dynamic class binding |
| `api/extract.ts` | DONE | PDF upload → Requirement[] extraction |
| `api/match.ts` | DONE | Requirement[] → AuditResult[] matching |
| `src/lib/corpus-search.ts` | DONE | MiniSearch wrapper with module-scope cache |
| `src/router/index.ts` | EXISTS | Vue Router with `/` and `/results` routes — **WILL BE REMOVED** (see Decision #1) |

---

## Key Decision #1: Ditch Vue Router — Use Conditional Rendering

**Problem:** `useAudit()` creates fresh state per call. Both UploadView and ResultsView need the same instance. With Vue Router, route components are separate — sharing state requires a singleton, provide/inject, or store.

**Decision:** Remove Vue Router. Use `v-if` conditional rendering in App.vue.

**Why this is right:**
- 2-page app with linear flow (upload → results). Router adds complexity for zero benefit.
- Call `useAudit()` once in App.vue, pass state as props to both views. No shared state gymnastics.
- Vue docs recommend this for simple apps before reaching for state management.
- No SSR concerns (pure SPA on Vercel), so module-scope singletons are safe but unnecessary.

**What changes:**
1. Remove `vue-router` from `main.ts` (`app.use(router)` → nothing)
2. Delete `src/router/index.ts`
3. App.vue calls `useAudit()` and passes state to child views via props
4. Navigation = flipping a `currentView` ref in App.vue

**Navigation flow:**
```
UploadView: user selects file → clicks "Start Audit" → status='processing'
App.vue: fires runAudit(file), watches requirements ref
When requirements.length > 0: currentView switches to 'results'
ResultsView: shows progressive results as match batches complete
```

---

## Key Decision #2: No Icon Library — Inline SVGs

**Problem:** No icon library is installed. Adding one (lucide, heroicons) is a dep for ~5 icons.

**Decision:** Use inline SVG for the 5 icons we need:
1. Upload cloud icon (UploadView idle state)
2. File/document icon (UploadView selected state)
3. Spinner (UploadView processing state)
4. Chevron down/up (RequirementCard expand toggle)
5. X circle (error state)

Keep them as simple `<svg>` elements in the templates. No library overhead.

---

## Key Decision #3: Light Mode Only

**Decision:** No dark mode. Light theme only. Skip all `dark:` variants during implementation. The OKLCH color tokens in `main.css` provide the light palette — use them directly without dark alternatives.

---

## Task 1: Rewrite App.vue (State Hub + View Switching)

**Replace the current stub entirely.**

### Script Logic

```typescript
import { ref, watch } from 'vue'
import UploadView from './views/UploadView.vue'
import ResultsView from './views/ResultsView.vue'
import { useAudit } from './composables/useAudit'

const audit = useAudit()
const currentView = ref<'upload' | 'results'>('upload')
const documentTitle = ref('')

function handleUpload(file: File) {
  documentTitle.value = file.name.replace(/\.pdf$/i, '')
  audit.runAudit(file)
}

// Navigate to results once extraction completes (requirements populated)
watch(audit.requirements, (reqs) => {
  if (reqs.length > 0) {
    currentView.value = 'results'
  }
})

function handleNewAudit() {
  currentView.value = 'upload'
}
```

### Template

```html
<div class="min-h-screen bg-gray-50 dark:bg-gray-950 text-gray-900 dark:text-gray-100">
  <UploadView
    v-if="currentView === 'upload'"
    :is-processing="audit.isProcessing.value"
    :error="audit.error.value"
    @upload="handleUpload"
  />
  <ResultsView
    v-else
    :results="audit.results.value"
    :requirements="audit.requirements.value"
    :progress="audit.progress.value"
    :summary="audit.summary.value"
    :is-processing="audit.isProcessing.value"
    :document-title="documentTitle"
    @new-audit="handleNewAudit"
  />
</div>
```

### Changes Required

1. Remove `import { RouterView } from 'vue-router'`
2. Remove `<RouterView />`
3. Add `useAudit()` call and view switching logic
4. Both views receive state as props — no injection needed

### main.ts Changes

```typescript
// REMOVE: import router from './router'
// REMOVE: app.use(router)
// Keep everything else
```

---

## Task 2: Build UploadView.vue

**Replace the stub entirely.**

### Props & Emits

```typescript
defineProps<{
  isProcessing: boolean
  error: string | null
}>()

const emit = defineEmits<{
  upload: [file: File]
}>()
```

### State Machine

Single `status` ref: `'idle' | 'dragover' | 'selected' | 'processing' | 'error'`

```typescript
const status = ref<'idle' | 'dragover' | 'selected' | 'processing' | 'error'>('idle')
const selectedFile = ref<File | null>(null)
const validationError = ref('')
const fileInputRef = ref<HTMLInputElement>()
```

**State transitions:**
- `idle` → `dragover` (on dragenter/dragover)
- `dragover` → `idle` (on dragleave)
- `idle`/`dragover` → `selected` (on drop/file-pick, if valid)
- `idle`/`dragover` → `error` (on drop/file-pick, if invalid)
- `selected` → `processing` (on "Start Audit" click)
- `processing` → (App.vue handles navigation to results)
- `error` → `idle` (on "Try Again" click)

**Sync with parent props:**
```typescript
// When parent sets isProcessing=true, reflect it
watch(() => props.isProcessing, (val) => {
  if (val) status.value = 'processing'
})

// When parent sets error, show it
watch(() => props.error, (val) => {
  if (val) {
    status.value = 'error'
    validationError.value = val
  }
})
```

### File Validation

```typescript
const MAX_FILE_SIZE = 4.5 * 1024 * 1024 // 4.5MB (Vercel limit)

function validateFile(file: File): string | null {
  if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
    return 'Only PDF files are accepted'
  }
  if (file.size > MAX_FILE_SIZE) {
    return `File too large (${formatSize(file.size)}). Maximum is 4.5 MB.`
  }
  return null
}

function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
```

### Event Handlers

```typescript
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
  status.value = 'processing' // Set immediately to prevent double-click
  emit('upload', selectedFile.value)
}

function reset() {
  status.value = 'idle'
  selectedFile.value = null
  validationError.value = ''
}
```

### Template Structure

```html
<div class="flex min-h-screen items-center justify-center p-4">
  <div class="w-full max-w-lg">
    <!-- Branding -->
    <h1 class="text-3xl font-bold text-center text-gray-900 dark:text-white">
      PolicyAudit
    </h1>
    <p class="mt-1 text-sm text-center text-gray-500 dark:text-gray-400">
      Upload a regulatory document to audit against policy corpus
    </p>

    <!-- Processing State (replaces drop zone) -->
    <div v-if="status === 'processing'"
      class="mt-6 flex flex-col items-center gap-3 rounded-xl border
             border-primary-200 dark:border-primary-800
             bg-primary-50 dark:bg-primary-950 p-12">
      <!-- Spinner SVG (animate-spin) -->
      <svg class="h-8 w-8 animate-spin text-primary-500" .../>
      <p class="text-sm font-medium text-primary-700 dark:text-primary-300">
        Extracting requirements from {{ selectedFile?.name }}...
      </p>
    </div>

    <!-- Drop Zone (idle / dragover / selected / error) -->
    <div v-else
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
          ? 'border-primary-500 bg-primary-50 dark:bg-primary-950'
          : status === 'error'
            ? 'border-error-400 bg-error-50 dark:border-error-600 dark:bg-error-950'
            : status === 'selected'
              ? 'border-primary-300 dark:border-primary-700 bg-white dark:bg-gray-900'
              : 'border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 hover:border-primary-400 hover:bg-primary-50 dark:hover:bg-primary-950'
      )"
    >
      <!-- IDLE: cloud upload icon + text -->
      <template v-if="status === 'idle' || status === 'dragover'">
        <svg class="h-10 w-10 text-gray-400 dark:text-gray-500" ...><!-- upload cloud --></svg>
        <p class="mt-3 text-sm font-medium text-gray-700 dark:text-gray-300">
          Drag PDF here or click to browse
        </p>
        <p class="mt-1 text-xs text-gray-500 dark:text-gray-400">
          PDF up to 4.5 MB
        </p>
      </template>

      <!-- SELECTED: file icon + name + size -->
      <template v-else-if="status === 'selected'">
        <svg class="h-10 w-10 text-primary-500" ...><!-- document icon --></svg>
        <p class="mt-3 text-sm font-medium text-gray-900 dark:text-white">
          {{ selectedFile?.name }}
        </p>
        <p class="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
          {{ formatSize(selectedFile?.size ?? 0) }}
        </p>
        <button @click.stop="reset"
          class="mt-2 text-xs text-gray-500 hover:text-error-500 dark:text-gray-400 dark:hover:text-error-400 underline">
          Remove
        </button>
      </template>

      <!-- ERROR: error icon + message -->
      <template v-else-if="status === 'error'">
        <svg class="h-10 w-10 text-error-500" ...><!-- x-circle icon --></svg>
        <p class="mt-3 text-sm font-medium text-error-700 dark:text-error-300">
          {{ validationError }}
        </p>
      </template>
    </div>

    <!-- Hidden file input -->
    <input ref="fileInputRef" type="file" accept=".pdf" class="hidden"
      aria-label="Upload PDF file" @change="onFileChange" />

    <!-- Action Buttons -->
    <div class="mt-4 flex justify-center">
      <button v-if="status === 'selected'" @click="startAudit"
        class="rounded-lg bg-primary-500 px-6 py-2.5 text-sm font-semibold text-white
               hover:bg-primary-600 active:bg-primary-700
               dark:bg-primary-600 dark:hover:bg-primary-500
               transition-colors">
        Start Audit
      </button>
      <button v-if="status === 'error'" @click="reset"
        class="rounded-lg bg-gray-200 px-6 py-2.5 text-sm font-semibold text-gray-700
               hover:bg-gray-300 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700
               transition-colors">
        Try Again
      </button>
    </div>
  </div>
</div>
```

### Accessibility

- Drop zone: `role="button"`, `tabindex="0"`, `@keydown.enter`
- File input: `aria-label="Upload PDF file"`
- Spinner: `aria-label="Processing"` on the SVG
- Processing text: wrap in `aria-live="polite"` container

---

## Task 3: Build ResultsView.vue + RequirementCard.vue

**Replace ResultsView stub, create new RequirementCard.**

### ResultsView Props

```typescript
import type { AuditResult, AuditSummary, Requirement } from '@/types/audit'
import type { DeepReadonly } from 'vue'

defineProps<{
  results: DeepReadonly<AuditResult[]>
  requirements: DeepReadonly<Requirement[]>
  progress: { completed: number; total: number }
  summary: AuditSummary | null
  isProcessing: boolean
  documentTitle: string  // From ExtractResponse — e.g., "APL 25-008"
}>()

defineEmits<{
  'new-audit': []
}>()
```

### Required Imports (All Components Using `cn`)

```typescript
// UploadView.vue, ResultsView.vue, RequirementCard.vue — all need this:
import { cn } from '@/utils/cn'
```

### Filter Logic

```typescript
const activeFilter = ref<'all' | 'met' | 'not_met' | 'needs_review'>('all')

const filteredResults = computed(() => {
  if (activeFilter.value === 'all') return props.results
  return props.results.filter(r => r.status === activeFilter.value)
})

const filterCounts = computed(() => ({
  all: props.results.length,
  met: props.results.filter(r => r.status === 'met').length,
  not_met: props.results.filter(r => r.status === 'not_met').length,
  needs_review: props.results.filter(r => r.status === 'needs_review').length,
}))
```

### ResultsView Template Structure

```html
<div class="mx-auto max-w-4xl p-4 sm:p-6">
  <!-- Header with Document Context (Tier 2 feature) -->
  <div class="flex items-center justify-between">
    <div>
      <h1 class="text-2xl font-bold text-gray-900 dark:text-white">
        {{ documentTitle || 'Audit Results' }}
      </h1>
      <p class="mt-0.5 text-sm text-gray-500 dark:text-gray-400">
        {{ progress.total }} requirements
        <span v-if="!isProcessing"> &middot; Processed {{ new Date().toLocaleDateString() }}</span>
      </p>
    </div>
    <button @click="$emit('new-audit')"
      class="rounded-lg border border-gray-300 dark:border-gray-700
             bg-white dark:bg-gray-800 px-4 py-2 text-sm font-medium
             text-gray-700 dark:text-gray-200
             hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors">
      Upload New
    </button>
  </div>

  <!-- Progress Bar (visible while processing) -->
  <div v-if="isProcessing" class="mt-4">
    <div class="flex justify-between text-xs text-gray-500 dark:text-gray-400 mb-1">
      <span>Analyzing requirements...</span>
      <span>{{ progress.completed }}/{{ progress.total }}</span>
    </div>
    <div class="h-2 w-full rounded-full bg-gray-200 dark:bg-gray-800 overflow-hidden">
      <div class="h-full rounded-full bg-primary-500 transition-all duration-500 ease-out"
        :style="{ width: progress.total ? `${(progress.completed / progress.total) * 100}%` : '0%' }"
      />
    </div>
  </div>

  <!-- Summary Cards -->
  <div v-if="summary" class="mt-6 grid grid-cols-2 sm:grid-cols-4 gap-3">
    <!-- Met -->
    <div class="rounded-lg border border-success-200 dark:border-success-800
                bg-success-50 dark:bg-success-950 p-4">
      <p class="text-xs font-medium text-success-600 dark:text-success-400">Met</p>
      <p class="text-2xl font-bold text-success-700 dark:text-success-300">{{ summary.met }}</p>
    </div>
    <!-- Not Met -->
    <div class="rounded-lg border border-error-200 dark:border-error-800
                bg-error-50 dark:bg-error-950 p-4">
      <p class="text-xs font-medium text-error-600 dark:text-error-400">Not Met</p>
      <p class="text-2xl font-bold text-error-700 dark:text-error-300">{{ summary.notMet }}</p>
    </div>
    <!-- Needs Review -->
    <div class="rounded-lg border border-warning-200 dark:border-warning-800
                bg-warning-50 dark:bg-warning-950 p-4">
      <p class="text-xs font-medium text-warning-600 dark:text-warning-400">Needs Review</p>
      <p class="text-2xl font-bold text-warning-700 dark:text-warning-300">{{ summary.needsReview }}</p>
    </div>
    <!-- Total -->
    <div class="rounded-lg border border-gray-200 dark:border-gray-800
                bg-white dark:bg-gray-900 p-4">
      <p class="text-xs font-medium text-gray-500 dark:text-gray-400">Total</p>
      <p class="text-2xl font-bold text-gray-900 dark:text-white">{{ summary.totalRequirements }}</p>
    </div>
  </div>

  <!-- Filter Tabs (segmented pill bar) -->
  <nav class="mt-6 inline-flex p-1 gap-1 bg-gray-100 dark:bg-gray-800/80 rounded-lg">
    <button v-for="filter in (['all', 'met', 'not_met', 'needs_review'] as const)"
      :key="filter"
      @click="activeFilter = filter"
      :class="cn(
        'px-3 py-1.5 text-xs font-medium rounded-md transition-colors',
        activeFilter === filter
          ? 'bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm'
          : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'
      )"
    >
      {{ filterLabel(filter) }}
      <span class="ml-1 text-gray-400 dark:text-gray-500">{{ filterCounts[filter] }}</span>
    </button>
  </nav>

  <!-- Results List with TransitionGroup -->
  <!-- NOTE: Parent needs `relative` so `absolute` leave positions correctly.
       Leave needs `w-full` to prevent width collapse when absolutely positioned. -->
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
    />
  </TransitionGroup>

  <!-- Empty state (when filter has no matches) -->
  <p v-if="filteredResults.length === 0 && results.length > 0"
    class="mt-8 text-center text-sm text-gray-500 dark:text-gray-400">
    No requirements match the selected filter.
  </p>
</div>
```

### Filter Label Helper

```typescript
function filterLabel(filter: string): string {
  const labels: Record<string, string> = {
    all: 'All',
    met: 'Met',
    not_met: 'Not Met',
    needs_review: 'Review',
  }
  return labels[filter] ?? filter
}
```

---

### RequirementCard.vue

**New file: `src/components/RequirementCard.vue`**

### Props

```typescript
import type { AuditResult } from '@/types/audit'
import type { DeepReadonly } from 'vue'

defineProps<{
  result: DeepReadonly<AuditResult>
}>()
```

### State

```typescript
const isExpanded = ref(false)
```

### Status Color Map

```typescript
const statusConfig = {
  met: {
    label: 'Met',
    badge: 'bg-success-100 text-success-700 dark:bg-success-900/50 dark:text-success-300',
    border: 'border-success-200 dark:border-success-800',
  },
  not_met: {
    label: 'Not Met',
    badge: 'bg-error-100 text-error-700 dark:bg-error-900/50 dark:text-error-300',
    border: 'border-error-200 dark:border-error-800',
  },
  needs_review: {
    label: 'Needs Review',
    badge: 'bg-warning-100 text-warning-700 dark:bg-warning-900/50 dark:text-warning-300',
    border: 'border-warning-200 dark:border-warning-800',
  },
} as const
```

### Confidence Color Logic

```typescript
function confidenceColor(confidence: number): string {
  if (confidence >= 0.9) return 'text-success-600 dark:text-success-400'
  if (confidence >= 0.7) return 'text-warning-600 dark:text-warning-400'
  return 'text-error-600 dark:text-error-400'
}
```

### Template

```html
<div :class="cn(
  'rounded-lg border bg-white dark:bg-gray-900 overflow-hidden transition-colors',
  statusConfig[result.status].border
)">
  <!-- Header Row -->
  <div class="flex items-center gap-3 px-4 py-3">
    <!-- Requirement Number -->
    <span class="text-xs font-mono text-gray-400 dark:text-gray-500">
      #{{ result.requirement.number }}
    </span>

    <!-- Status Badge -->
    <span :class="cn(
      'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium',
      statusConfig[result.status].badge
    )">
      {{ statusConfig[result.status].label }}
    </span>

    <!-- Confidence -->
    <span :class="cn('ml-auto text-xs font-medium', confidenceColor(result.confidence))">
      {{ Math.round(result.confidence * 100) }}%
    </span>

    <!-- Expand Toggle (only if evidence exists or has auditor notes) -->
    <button v-if="result.evidence || result.auditorNotes"
      @click="isExpanded = !isExpanded"
      class="p-1 text-gray-400 hover:text-gray-600 dark:text-gray-500 dark:hover:text-gray-300 transition-colors"
      :aria-expanded="isExpanded"
      aria-label="Toggle evidence details"
    >
      <!-- Chevron SVG (rotates when expanded) -->
      <svg :class="cn('h-4 w-4 transition-transform', isExpanded && 'rotate-180')" .../>
    </button>
  </div>

  <!-- Requirement Text -->
  <p class="px-4 pb-3 text-sm text-gray-700 dark:text-gray-300 leading-relaxed">
    {{ result.requirement.text }}
  </p>

  <!-- Expandable Evidence Section (CSS Grid height animation) -->
  <div :class="cn(
    'grid transition-all duration-300 ease-in-out',
    isExpanded ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
  )">
    <div class="overflow-hidden">
      <div class="border-t border-gray-100 dark:border-gray-800 px-4 py-3 space-y-3">

        <!-- Primary Evidence -->
        <template v-if="result.evidence">
          <div class="text-xs">
            <span class="font-medium text-gray-900 dark:text-white">
              {{ result.evidence.policyId }}
            </span>
            <span class="text-gray-500 dark:text-gray-400">
              — {{ result.evidence.policyTitle }}, Page {{ result.evidence.pageNumber }}
            </span>
          </div>
          <!-- Verbatim Quote -->
          <blockquote class="border-l-2 border-primary-300 dark:border-primary-700
                            pl-3 text-xs text-gray-600 dark:text-gray-400 italic leading-relaxed">
            "{{ result.evidence.quotedExcerpt }}"
          </blockquote>
          <!-- Relevance -->
          <p class="text-xs text-gray-500 dark:text-gray-400">
            {{ result.evidence.relevanceExplanation }}
          </p>
        </template>

        <!-- No Evidence (not_met) -->
        <p v-else class="text-xs text-gray-500 dark:text-gray-400 italic">
          No matching policy evidence found.
        </p>

        <!-- Alternate Evidence -->
        <template v-if="result.alternateEvidence.length > 0">
          <p class="text-xs font-medium text-gray-500 dark:text-gray-400 mt-2">
            Alternate Evidence
          </p>
          <div v-for="(alt, i) in result.alternateEvidence" :key="i"
            class="rounded border border-dashed border-gray-200 dark:border-gray-700 p-2 text-xs">
            <span class="font-medium text-gray-700 dark:text-gray-300">
              {{ alt.policyId }}
            </span>
            <span class="text-gray-500 dark:text-gray-400">
              — Page {{ alt.pageNumber }}
            </span>
            <p class="mt-1 text-gray-500 dark:text-gray-400">
              {{ alt.relevanceExplanation }}
            </p>
          </div>
        </template>

        <!-- Auditor Notes -->
        <p v-if="result.auditorNotes"
          class="text-xs italic text-gray-500 dark:text-gray-400 mt-2">
          {{ result.auditorNotes }}
        </p>
      </div>
    </div>
  </div>
</div>
```

---

## Task 4: Remove Vue Router

### Files to modify:
1. **`src/main.ts`** — Remove `import router` and `app.use(router)`
2. **Delete `src/router/index.ts`**
3. **`package.json`** — Optionally remove `vue-router` dep (or leave it, harmless)

### main.ts after changes:
```typescript
import { createApp } from 'vue'
import App from './App.vue'
import './assets/main.css'

createApp(App).mount('#app')
```

---

## Execution Order

```
1. Remove Vue Router (main.ts + delete router/index.ts)
2. Rewrite App.vue (state hub + view switching)
3. Build UploadView.vue (drag-drop + file validation + state machine)
4. Build RequirementCard.vue (status badge + expandable evidence)
5. Build ResultsView.vue (summary cards + progress bar + filter tabs + TransitionGroup)
6. Smoke test with vercel dev + test PDF upload
7. Quick responsive check
```

**Why this order:**
- Router removal first (unblocks App.vue rewrite)
- App.vue second (parent must exist before children)
- UploadView third (entry point, simpler, can test independently)
- RequirementCard before ResultsView (ResultsView imports it)
- Smoke test at end

---

## TransitionGroup Implementation Notes

Based on Vue docs research:

1. **Keys must be primitive** — use `result.requirement.number` (a number), NOT the object itself
2. **shallowRef + full array replacement** — already done in `useAudit.ts` (`results.value = [...results.value, ...newBatch]`). This triggers reactivity correctly for TransitionGroup.
3. **Leave animation needs `absolute w-full`** — `absolute` removes from flow for FLIP; `w-full` prevents width collapse. Parent div needs `relative`.
4. **Move transitions use FLIP** — `move-class="transition-transform duration-300"` handles automatic repositioning when filtering
5. **No stagger needed** — cards arrive in batches of 8 from async calls. Natural stagger from network timing.

---

## SVG Icons (Inline, No Library)

### Upload Cloud (UploadView idle)
```html
<svg class="h-10 w-10" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.5">
  <path stroke-linecap="round" stroke-linejoin="round" d="M12 16.5V9.75m0 0 3 3m-3-3-3 3M6.75 19.5a4.5 4.5 0 0 1-1.41-8.775 5.25 5.25 0 0 1 10.233-2.33 3 3 0 0 1 3.758 3.848A3.752 3.752 0 0 1 18 19.5H6.75Z" />
</svg>
```

### Document (UploadView selected)
```html
<svg class="h-10 w-10" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.5">
  <path stroke-linecap="round" stroke-linejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25m2.25 0H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Z" />
</svg>
```

### Spinner (UploadView processing)
```html
<svg class="h-8 w-8 animate-spin" fill="none" viewBox="0 0 24 24">
  <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4" />
  <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
</svg>
```

### Chevron Down (RequirementCard expand)
```html
<svg class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
  <path stroke-linecap="round" stroke-linejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" />
</svg>
```

### X Circle (error state)
```html
<svg class="h-10 w-10" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.5">
  <path stroke-linecap="round" stroke-linejoin="round" d="m9.75 9.75 4.5 4.5m0-4.5-4.5 4.5M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
</svg>
```

---

## useAudit Composable — One Fix Needed

**Problem:** `runAudit` is a single async function that extracts AND then matches. App.vue needs to know when extraction is done (requirements populated) to switch views, while matching continues.

**Current behavior review:** Looking at `useAudit.ts`:
1. `runAudit` sets `isProcessing = true`
2. Calls `/api/extract` and sets `requirements.value = reqs`
3. Then loops through match batches
4. Sets `isProcessing = false` when all done

**The navigation flow works.** The `watch(audit.requirements)` in App.vue fires as soon as step 2 completes. The view switches to ResultsView. Steps 3-4 continue, pushing results progressively.

**One fix needed (found in review):** Add `requirements.value = []` at the top of `runAudit`, alongside the existing `results.value = []` reset. Without this, a second audit attempt where extraction fails would keep stale requirements from the previous run, preventing the watch from re-firing (it checks `reqs.length > 0` which would already be true).

```typescript
// Line 36 of useAudit.ts — add this line:
requirements.value = []  // Reset to prevent stale state on re-audit
results.value = []       // Already exists
```

---

## Success Criteria

- [ ] Upload page: drag-drop PDF with file validation, processing spinner
- [ ] Results page: 4 summary cards updating in real-time as batches complete
- [ ] Progress bar: shows completed/total during processing
- [ ] RequirementCards: status badge (colored), confidence %, expandable evidence with verbatim quotes
- [ ] Filter tabs: All / Met / Not Met / Needs Review with counts
- [ ] TransitionGroup: cards fade+slide in as batches arrive, reposition on filter
- [ ] Light mode only: clean light theme, no dark: variants
- [ ] Responsive: stacks to 1-2 columns on mobile, 4-column grid on desktop
- [ ] Full pipeline: upload PDF → see spinner → see cards appear progressively → filter results
