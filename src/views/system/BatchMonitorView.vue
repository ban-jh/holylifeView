<template>
  <div class="batch-monitor">
    <header class="page-header">
      <div class="page-title">QT 배치 모니터링</div>
      <div class="page-desc">생명의 삶과 매일성경의 매일 수집 결과 및 배치 실행 이력을 확인합니다.</div>
    </header>
    <div v-if="previewMode" class="preview-banner">화면 미리보기 — 표시된 수집 내역은 샘플이며 실제 DB를 조회하거나 배치를 실행하지 않습니다.</div>

    <section class="monitor-toolbar">
      <label class="date-control">
        <span>확인 날짜</span>
        <input v-model="selectedDate" type="date" @change="loadMonitor">
      </label>
      <button class="monitor-button secondary" :disabled="loading || running" @click="loadMonitor">
        {{ loading ? '조회 중...' : '새로고침' }}
      </button>
      <span class="timezone-note">배치 기준 시간대: 한국 표준시 (Asia/Seoul)</span>
    </section>

    <div v-if="errorMessage" class="monitor-error" role="alert">
      <strong>모니터링 정보를 불러오지 못했습니다.</strong>
      <span>{{ errorMessage }}</span>
    </div>

    <section class="source-grid" aria-label="QT 출처별 수집 현황">
      <article v-for="source in sourceCards" :key="source.source" class="source-card">
        <div class="source-card-top">
          <div>
            <div class="source-name">{{ source.displayName }}</div>
            <div class="source-date">{{ selectedDate }}</div>
          </div>
          <span class="status-pill" :class="sourceStatusClass(source.source)">{{ sourceStatusText(source.source) }}</span>
        </div>
        <template v-if="source.saved">
          <div class="source-title">{{ source.title }}</div>
          <div class="source-reference">{{ source.bibleRef || '본문 범위 정보 없음' }}</div>
          <div class="source-foot">본문 {{ source.bibleTextLength || 0 }}자 · 저장 {{ formatDateTime(source.createdAt) }}</div>
        </template>
        <div v-else class="source-empty">선택한 날짜의 QT 데이터가 저장되지 않았습니다.</div>
      </article>
    </section>

    <section class="monitor-panel">
      <div class="panel-heading">
        <div>
          <h2>수동 실행</h2>
          <p>누락되거나 실패한 배치를 다시 실행합니다. 실행 결과는 아래 이력에 반영됩니다.</p>
        </div>
      </div>
      <div class="run-controls">
        <label>
          <span>실행 대상</span>
          <select v-model="selectedSource" :disabled="running">
            <option value="all">생명의 삶 + 매일성경</option>
            <option value="duranno">생명의 삶</option>
            <option value="sum">매일성경</option>
          </select>
        </label>
        <button class="monitor-button primary" :disabled="previewMode || running || (selectedSource !== 'duranno' && selectedDate !== today)" @click="runBatch">
          {{ running ? '배치 실행 중...' : '선택한 날짜 다시 실행' }}
        </button>
      </div>
      <p v-if="selectedDate !== today && selectedSource !== 'duranno'" class="run-hint warning">
        매일성경은 현재 오늘의 본문만 제공하는 수집 주소를 사용하므로, 과거 날짜는 생명의 삶만 다시 실행할 수 있습니다.
      </p>
      <p v-else class="run-hint">
        매일성경은 오늘 날짜만 수집할 수 있습니다. 생명의 삶은 선택한 날짜로 수집합니다.
      </p>
      <div v-if="runMessage" class="run-message" :class="{ failed: runFailed }" role="status">{{ runMessage }}</div>
    </section>

    <section class="monitor-panel history-panel">
      <div class="panel-heading">
        <div>
          <h2>{{ selectedDate }} 실행 이력</h2>
          <p>스케줄 실행과 수동 실행을 모두 표시합니다.</p>
        </div>
        <span class="history-count">{{ executions.length }}회</span>
      </div>
      <div class="table-wrap">
        <table class="history-table">
          <thead>
            <tr>
              <th>출처</th>
              <th>상태</th>
              <th>시작 시각</th>
              <th>종료 시각</th>
              <th>실행 메시지</th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="loading">
              <td colspan="5" class="empty-row">실행 이력을 조회하고 있습니다...</td>
            </tr>
            <tr v-else-if="executions.length === 0">
              <td colspan="5" class="empty-row">선택한 날짜의 배치 실행 이력이 없습니다.</td>
            </tr>
            <tr v-for="execution in executions" :key="execution.executionId">
              <td>{{ sourceName(execution.source) }}</td>
              <td><span class="history-status" :class="statusClass(execution.status)">{{ execution.status || 'UNKNOWN' }}</span></td>
              <td>{{ formatDateTime(execution.startTime || execution.createTime) }}</td>
              <td>{{ formatDateTime(execution.endTime) }}</td>
              <td class="message-cell" :title="execution.exitMessage || execution.exitCode || ''">
                {{ execution.exitMessage || execution.exitCode || '—' }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { qtBatchApi } from '@/api'
import { useToast } from '@/composables/useToast'

interface DailyResult {
  source: string
  displayName: string
  saved: boolean
  title: string | null
  bibleRef: string | null
  bibleTextLength: number | null
  createdAt: string | null
}

interface BatchExecution {
  executionId: number
  jobName: string
  source: string
  jobDate: string
  status: string
  exitCode: string | null
  exitMessage: string | null
  createTime: string | null
  startTime: string | null
  endTime: string | null
}

const { showToast } = useToast()
const route = useRoute()
const previewMode = import.meta.env.DEV && route.query.preview === 'true'
const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date())
const selectedDate = ref(today)
const selectedSource = ref<'all' | 'duranno' | 'sum'>('all')
const dailyResults = ref<DailyResult[]>([])
const executions = ref<BatchExecution[]>([])
const loading = ref(false)
const running = ref(false)
const errorMessage = ref('')
const runMessage = ref('')
const runFailed = ref(false)

const sourceCards = computed(() => dailyResults.value)

function sourceName(source: string) {
  return source === 'duranno' ? '생명의 삶' : source === 'sum' ? '매일성경' : source || '알 수 없음'
}

function sourceStatusText(source: string) {
  const data = dailyResults.value.find((item) => item.source === source)
  if (data?.saved) return '수집 완료'
  const latest = executions.value.find((item) => item.source === source)
  if (latest?.status === 'FAILED' || latest?.status === 'STOPPED') return '실행 실패'
  if (latest?.status === 'COMPLETED') return '저장 확인 필요'
  if (latest?.status === 'STARTED' || latest?.status === 'STARTING') return '실행 중'
  return '미수집'
}

function sourceStatusClass(source: string) {
  const text = sourceStatusText(source)
  return text === '수집 완료' ? 'success' : text === '실행 실패' ? 'failed' : text === '실행 중' ? 'running' : 'missing'
}

function statusClass(status: string) {
  return status === 'COMPLETED' ? 'success' : status === 'FAILED' || status === 'STOPPED' ? 'failed' : 'running'
}

function formatDateTime(value: string | null) {
  return value ? value.replace('T', ' ').slice(0, 19) : '—'
}

async function loadMonitor() {
  loading.value = true
  errorMessage.value = ''
  try {
    const response = await qtBatchApi.getMonitor(selectedDate.value)
    dailyResults.value = response.data.dailyResults || []
    executions.value = response.data.executions || []
  } catch (error: any) {
    errorMessage.value = error.response?.data?.detail || error.response?.data?.message || error.message || '서버 연결을 확인해주세요.'
    dailyResults.value = []
    executions.value = []
  } finally {
    loading.value = false
  }
}

async function runBatch() {
  if (selectedSource.value !== 'duranno' && selectedDate.value !== today) return
  running.value = true
  runMessage.value = ''
  runFailed.value = false
  try {
    const response = await qtBatchApi.run(selectedSource.value, selectedDate.value)
    const result = response.data || {}
    const statusEntries = [
      ['duranno', '생명의 삶'],
      ['sum', '매일성경'],
    ].filter(([key]) => result[key])
    runFailed.value = Boolean(result.error) || statusEntries.some(([key]) => result[key] !== 'COMPLETED')
    runMessage.value = result.error
      ? `실행 오류: ${result.error}`
      : statusEntries.length > 0
        ? `실행 결과: ${statusEntries.map(([key, name]) => `${name} ${result[key]}`).join(' · ')}`
        : '배치 실행 요청이 처리되었습니다.'
    showToast(runFailed.value ? '배치 실행에 실패했습니다. 실행 이력을 확인해주세요.' : '배치 실행이 끝났습니다.')
  } catch (error: any) {
    runFailed.value = true
    runMessage.value = error.response?.data?.detail || error.response?.data?.message || error.message || '배치 실행 요청에 실패했습니다.'
    showToast('배치를 실행하지 못했습니다.')
  } finally {
    running.value = false
    await loadMonitor()
  }
}

watch(selectedDate, (date) => {
  if (date === today && selectedSource.value === 'duranno') selectedSource.value = 'all'
})

function loadPreview() {
  dailyResults.value = [
    { source: 'duranno', displayName: '생명의 삶', saved: true, title: '말씀을 붙들고 오늘을 살아가기', bibleRef: '시편 119:105–112', bibleTextLength: 1248, createdAt: `${today}T04:02:18` },
    { source: 'sum', displayName: '매일성경', saved: false, title: null, bibleRef: null, bibleTextLength: 0, createdAt: null },
  ]
  executions.value = [
    { executionId: 2026113001, jobName: 'qtCrawlJob', source: 'duranno', jobDate: today, status: 'COMPLETED', exitCode: 'COMPLETED', exitMessage: null, createTime: `${today}T04:00:01`, startTime: `${today}T04:00:02`, endTime: `${today}T04:02:18` },
    { executionId: 2026113002, jobName: 'qtSumCrawlJob', source: 'sum', jobDate: today, status: 'FAILED', exitCode: 'FAILED', exitMessage: '매일성경 QT 결과에 성경 본문이 없습니다.', createTime: `${today}T04:05:01`, startTime: `${today}T04:05:02`, endTime: `${today}T04:05:15` },
  ]
  runMessage.value = '미리보기에서는 실행 버튼이 비활성화됩니다.'
}

onMounted(() => previewMode ? loadPreview() : loadMonitor())
</script>

<style scoped>
.batch-monitor { max-width: 1200px; margin: 0 auto; }
.preview-banner { margin: -8px 0 18px; padding: 11px 14px; border: 1px solid #e6c979; border-radius: 8px; background: #fff8df; color: #76580a; font-size: 12px; }
.monitor-toolbar, .run-controls, .panel-heading, .source-card-top { display: flex; align-items: center; justify-content: space-between; gap: 16px; }
.monitor-toolbar { margin: 20px 0; flex-wrap: wrap; }
.date-control, .run-controls label { display: flex; align-items: center; gap: 10px; color: var(--text-secondary); font-size: 13px; }
.date-control input, .run-controls select { min-height: 38px; padding: 7px 10px; border: 1px solid var(--border); border-radius: 8px; background: #fff; color: var(--text-primary); }
.timezone-note { margin-left: auto; color: var(--text-muted); font-size: 12px; }
.monitor-button { min-height: 38px; border: 0; border-radius: 8px; padding: 0 16px; font-weight: 600; cursor: pointer; }
.monitor-button:disabled { opacity: .55; cursor: not-allowed; }
.monitor-button.primary { background: var(--accent); color: #fff; }
.monitor-button.secondary { background: #fff; border: 1px solid var(--border); color: var(--text-primary); }
.source-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; margin-bottom: 18px; }
.source-card, .monitor-panel { background: #fff; border: 1px solid var(--border); border-radius: 12px; box-shadow: 0 2px 10px rgba(49, 34, 23, .04); }
.source-card { min-height: 150px; padding: 20px; }
.source-name { font-size: 16px; font-weight: 700; color: var(--text-primary); }
.source-date, .source-foot { margin-top: 5px; color: var(--text-muted); font-size: 12px; }
.source-title { margin-top: 20px; font-size: 15px; font-weight: 600; color: var(--text-primary); }
.source-reference { margin-top: 5px; color: var(--text-secondary); font-size: 13px; }
.source-empty { margin-top: 20px; color: var(--text-muted); font-size: 13px; }
.status-pill, .history-status { display: inline-flex; align-items: center; border-radius: 999px; padding: 5px 10px; font-size: 11px; font-weight: 700; white-space: nowrap; }
.success { background: #e8f5ed; color: #267547; }
.failed { background: #fdeceb; color: #b5423b; }
.running { background: #fff4d8; color: #946b08; }
.missing { background: #f1efed; color: #756c65; }
.monitor-panel { padding: 20px; margin-bottom: 18px; }
.panel-heading { margin-bottom: 18px; }
.panel-heading h2 { margin: 0; color: var(--text-primary); font-size: 16px; }
.panel-heading p { margin: 5px 0 0; color: var(--text-muted); font-size: 12px; }
.run-controls { justify-content: flex-start; flex-wrap: wrap; }
.run-hint { margin: 12px 0 0; color: var(--text-muted); font-size: 12px; }
.run-hint.warning { color: #9a6b10; }
.run-message, .monitor-error { display: flex; flex-direction: column; gap: 5px; margin-top: 14px; border-radius: 8px; padding: 12px 14px; background: #edf6ef; color: #286b3f; font-size: 13px; }
.run-message.failed, .monitor-error { background: #fff0ef; color: #a53c36; }
.monitor-error { margin: 0 0 16px; }
.history-count { color: var(--text-muted); font-size: 12px; }
.table-wrap { overflow-x: auto; }
.history-table { width: 100%; border-collapse: collapse; font-size: 13px; }
.history-table th, .history-table td { padding: 11px 10px; border-bottom: 1px solid var(--border); text-align: left; vertical-align: top; }
.history-table th { color: var(--text-muted); font-size: 11px; font-weight: 600; white-space: nowrap; }
.history-table td { color: var(--text-secondary); }
.message-cell { max-width: 380px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.empty-row { padding: 28px !important; text-align: center !important; color: var(--text-muted) !important; }
@media (max-width: 680px) { .source-grid { grid-template-columns: 1fr; } .monitor-toolbar { align-items: flex-start; } .timezone-note { width: 100%; margin-left: 0; } .monitor-panel { padding: 15px; } }
</style>
