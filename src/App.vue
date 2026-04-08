<script setup lang="ts">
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

watch(audit.requirements, (reqs) => {
  if (reqs.length > 0) {
    currentView.value = 'results'
  }
})

function handleNewAudit() {
  currentView.value = 'upload'
}
</script>

<template>
  <div class="min-h-screen bg-gray-50 text-gray-900">
    <UploadView
      v-if="currentView === 'upload'"
      :is-processing="audit.isProcessing.value"
      :error="audit.error.value"
      :phase="audit.phase.value"
      :extraction-progress="audit.extractionProgress.value"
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
      :warnings="audit.warnings.value"
      :retrying-requirements="audit.retryingRequirements.value"
      @new-audit="handleNewAudit"
      @retry-requirement="audit.retryRequirement"
      @update-status="audit.updateStatus"
      @update-evidence="audit.updateEvidence"
      @add-requirement="audit.addRequirement"
      @edit-requirement="audit.editRequirement"
      @delete-requirement="audit.deleteRequirement"
      @update-explanation="audit.updateExplanation"
    />
  </div>
</template>
