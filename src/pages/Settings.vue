<template>
  <section class="page-grid">
    <div class="page-heading"><p>设置</p><h1>加密、导入导出与主题</h1></div>
    <section class="panel">
      <h2>加密设置</h2>
      <n-alert :type="encryptionReady ? 'success' : 'warning'">当前状态：{{ encryptionReady ? '密钥已在本次会话解锁' : '关闭页面后需重新输入密码' }} · {{ encryptionHint }}</n-alert>
      <n-input v-model:value="password" type="password" show-password-on="click" placeholder="设置或修改加密密码" />
      <n-button type="primary" @click="setPassword(password, '本地会话密钥')">保存密码</n-button>
      <n-button @click="lockEncryption">锁定会话密钥</n-button>
    </section>
    <section class="panel">
      <h2>数据管理</h2>
      <n-space>
        <n-button @click="exportData(false)">导出 JSON</n-button>
        <n-button @click="exportData(true)">加密导出 JSON</n-button>
        <n-upload :show-file-list="false" accept=".ged" @change="importGedcom"><n-button>导入 GEDCOM</n-button></n-upload>
        <n-upload :show-file-list="false" accept=".json" @change="onImportJsonSelected"><n-button type="warning">导入 JSON</n-button></n-upload>
      </n-space>
    </section>
    <n-modal :show="importSummaryShow" preset="dialog" title="导入确认" positive-text="确认导入" negative-text="取消" :loading="importing" @positive-click="confirmImport" @negative-click="cancelImport" @esc="cancelImport">
      <template v-if="importSummary">
        <p style="margin-bottom:8px">备份时间：{{ importSummary.exportedAt }} · {{ importSummary.encrypted ? '已加密' : '未加密' }}</p>
        <n-table :bordered="false" :single-line="false" size="small">
          <thead><tr><th>类别</th><th>总条数</th><th>新增</th><th>重复跳过</th></tr></thead>
          <tbody>
            <tr><td>成员</td><td>{{ importSummary.totalMembers }}</td><td>{{ importSummary.newMembers }}</td><td>{{ importSummary.duplicateMembers }}</td></tr>
            <tr><td>故事</td><td>{{ importSummary.totalStories }}</td><td>{{ importSummary.newStories }}</td><td>{{ importSummary.duplicateStories }}</td></tr>
            <tr><td>照片</td><td>{{ importSummary.totalPhotos }}</td><td>{{ importSummary.newPhotos }}</td><td>{{ importSummary.duplicatePhotos }}</td></tr>
            <tr><td>规划</td><td>{{ importSummary.totalPlans }}</td><td>{{ importSummary.newPlans }}</td><td>{{ importSummary.duplicatePlans }}</td></tr>
          </tbody>
        </n-table>
        <n-alert v-if="noNewData" type="info" style="margin-top:8px">所有数据均已存在，无需导入。</n-alert>
      </template>
    </n-modal>
    <section class="panel">
      <h2>主题设置</h2>
      <n-radio-group v-model:value="theme" @update:value="updateTheme">
        <n-radio-button value="light">浅色</n-radio-button>
        <n-radio-button value="dark">深色</n-radio-button>
      </n-radio-group>
    </section>
  </section>
</template>

<script setup lang="ts">
import { storeToRefs } from 'pinia'
import { computed, onMounted, ref } from 'vue'
import type { UploadFileInfo } from 'naive-ui'
import type { ImportResult, ImportSummary } from '@/types/import-export'
import { useFamilyStore } from '@/stores/familyStore'
import { useStoryStore } from '@/stores/storyStore'
import { usePhotoStore } from '@/stores/photoStore'
import { useLegacyStore } from '@/stores/legacyStore'
import { useSettingsStore } from '@/stores/settingsStore'
import { buildExportPayload, downloadJson } from '@/utils/export'
import { buildImportResult, parseImportFile } from '@/utils/import'
import { parseGedcom } from '@/utils/gedcom-parser'
import { useMessage } from 'naive-ui'

const password = ref('')
const settings = useSettingsStore()
const family = useFamilyStore()
const story = useStoryStore()
const photo = usePhotoStore()
const legacy = useLegacyStore()
const message = useMessage()
const { encryptionReady, encryptionHint, theme } = storeToRefs(settings)
const { setPassword, lockEncryption, setTheme } = settings

const importSummaryShow = ref(false)
const importing = ref(false)
const pendingImport = ref<ImportResult | null>(null)
const importSummary = computed<ImportSummary | null>(() => pendingImport.value?.summary ?? null)
const noNewData = computed(() => {
  if (!pendingImport.value) return false
  const { members, stories, photos, plans } = pendingImport.value
  return members.length === 0 && stories.length === 0 && photos.length === 0 && plans.length === 0
})

async function exportData(encrypted: boolean) {
  const payload = await buildExportPayload({ family: family.members, stories: story.stories, photos: photo.photos, legacyPlans: legacy.plans }, encrypted)
  downloadJson(payload)
}

async function importGedcom(options: { file: UploadFileInfo }) {
  const raw = options.file.file
  if (!raw) return
  const members = parseGedcom(await raw.text())
  for (const member of members) await family.addMember(member)
}

async function onImportJsonSelected(options: { file: UploadFileInfo }) {
  const raw = options.file.file
  if (!raw) return
  try {
    const payload = await parseImportFile(raw)
    const result = buildImportResult(payload, family.members, story.stories, photo.photos, legacy.plans)
    pendingImport.value = result
    importSummaryShow.value = true
  } catch (e: unknown) {
    message.error(e instanceof Error ? e.message : '导入失败')
  }
}

async function confirmImport() {
  if (!pendingImport.value) return false
  importing.value = true
  try {
    const { members: newMembers, stories: newStories, photos: newPhotos, plans: newPlans } = pendingImport.value
    for (const m of newMembers) await family.addMember(m)
    for (const s of newStories) await story.saveStory(s)
    for (const p of newPhotos) await photo.savePhoto(p)
    for (const p of newPlans) await legacy.savePlan(p)
    message.success(`导入完成：${newMembers.length} 名成员、${newStories.length} 条故事、${newPhotos.length} 张照片、${newPlans.length} 项规划`)
    importSummaryShow.value = false
    pendingImport.value = null
  } catch {
    message.error('导入过程中发生错误')
    return false
  } finally {
    importing.value = false
  }
}

function cancelImport() {
  importSummaryShow.value = false
  pendingImport.value = null
}

function updateTheme(value: string | number) {
  setTheme(value as 'light' | 'dark')
}

onMounted(async () => {
  await Promise.all([family.hydrate(), story.hydrate(), photo.hydrate(), legacy.hydrate()])
})
</script>
