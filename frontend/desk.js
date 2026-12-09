import { renderBulletin } from './bulletin.js'
import { bulletinStore } from '@/bulletin/store'
import { syncDeclassifyMirror } from '@/bulletin/declassify-bridge'

/* 档案简报编辑台 + 解密审查工作台的页面控制器（原生 JS，数据规则全部在 @/bulletin/store）。 */

const $ = (selector, root = document) => root.querySelector(selector)
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector))

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function htmlToText(html) {
  const template = document.createElement('template')
  template.innerHTML = String(html ?? '')
  return (template.content.textContent || '').replace(/\s+/g, ' ').trim()
}

function fmtTime(iso) {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
}

const state = bulletinStore.getState()
const ui = {
  editingCode: state.versions[0]?.code ?? 'A-01',
  reviewKeyword: '',
}

const els = {
  editorSection: $('#editor-section'),
  title: $('#bulletin-title'),
  code: $('#version-code'),
  kind: $('#version-kind'),
  author: $('#editor-author'),
  draft: $('#draft'),
  notes: $('#review-notes'),
  published: $('#published'),
  previewVersion: $('#preview-version'),
  message: $('#desk-message'),
  versionsBody: $('#versions-body'),
  appVersion: $('#application-version'),
  applicant: $('#application-applicant'),
  approver: $('#approver'),
  applicationsBody: $('#applications-body'),
  receiptSearch: $('#receipt-search'),
  reviewer: $('#reviewer'),
  reviewList: $('#review-list'),
  tracePanel: $('#trace-panel'),
  eventLog: $('#event-log'),
}

function setMessage(text, kind = 'ok') {
  els.message.textContent = text || ''
  els.message.className = `blt-msg ${kind === 'error' ? 'error' : 'ok'}`
}

function syncPreview() {
  renderBulletin(els.published, els.draft.value)
  els.previewVersion.textContent = `版本 ${els.code.value.trim() || ui.editingCode || '—'}`
}

function wrapSelection(tag) {
  const textarea = els.draft
  const start = textarea.selectionStart ?? textarea.value.length
  const end = textarea.selectionEnd ?? textarea.value.length
  const selected = textarea.value.slice(start, end) || '加粗文字'
  const wrapped = `<${tag}>${selected}</${tag}>`
  textarea.setRangeText(wrapped, start, end, 'select')
  textarea.focus()
  syncPreview()
}

function loadVersionIntoEditor(code) {
  const version = bulletinStore.findVersion({ code })
  if (!version) return
  ui.editingCode = version.code
  els.title.value = bulletinStore.getBulletin(version.bulletinId)?.title ?? version.title
  els.code.value = version.code
  els.kind.value = version.kind || '原版'
  els.author.value = version.author || ''
  els.draft.value = version.bodyHtml || ''
  els.notes.value = version.notes || ''
  syncPreview()
}

// ---------- 渲染：版本表 ----------

function renderVersions() {
  const currentAppCode = els.appVersion.value
  els.versionsBody.innerHTML = bulletinStore.getState().versions.map((v) => {
    const reviewBadge = `<span class="blt-badge status-${v.reviewStatus}">${escapeHtml(v.reviewStatus)}</span>`
    const receipt = v.receiptNo ? `<div class="blt-cell-muted" style="margin-top:4px;font-family:ui-monospace,monospace;">回执 ${escapeHtml(v.receiptNo)}</div>` : ''
    return `
      <tr data-testid="version-row-${escapeHtml(v.code)}" data-version-code="${escapeHtml(v.code)}">
        <td>
          <span class="blt-badge kind">${escapeHtml(v.kind)}</span>
          <span class="cell-code">${escapeHtml(v.code)}</span>
        </td>
        <td>
          <div style="font-weight:600;">${escapeHtml(v.title)}</div>
          <div class="blt-clamp blt-cell-muted">${escapeHtml(htmlToText(v.bodyHtml))}</div>
        </td>
        <td>
          <div class="blt-notes" data-testid="version-notes-${escapeHtml(v.code)}">
            <div class="blt-notes-title"><span class="blt-internal-flag">🔒 内审</span> 编目复核备注</div>
            ${escapeHtml(v.notes || '（暂无复核备注）')}
          </div>
        </td>
        <td>${reviewBadge}${receipt}</td>
        <td>${escapeHtml(v.author || '—')}<div class="blt-cell-muted" style="font-size:12px;">${fmtTime(v.savedAt)}</div></td>
        <td>
          <div class="blt-row-actions">
            <button type="button" class="blt-btn small" data-action="edit-version" data-code="${escapeHtml(v.code)}" data-testid="edit-version-${escapeHtml(v.code)}">编辑</button>
            <button type="button" class="blt-btn small primary" data-action="submit-review" data-code="${escapeHtml(v.code)}" data-testid="submit-review-${escapeHtml(v.code)}">送审（送交审读）</button>
          </div>
        </td>
      </tr>`
  }).join('') || `<tr><td colspan="6" class="blt-empty">暂无目录版本，请在上方编辑台保存</td></tr>`

  const options = bulletinStore.getState().versions
    .map((v) => `<option value="${escapeHtml(v.code)}">${escapeHtml(`${v.code} · ${v.kind} · ${v.title}`)}</option>`)
    .join('')
  els.appVersion.innerHTML = options
  if (currentAppCode && bulletinStore.findVersion({ code: currentAppCode })) {
    els.appVersion.value = currentAppCode
  } else if (ui.editingCode) {
    els.appVersion.value = ui.editingCode
  }
}

// ---------- 渲染：公开申请表 ----------

function publicBoundaryCell(app) {
  const view = bulletinStore.resolvePublicView({ app: app.applyNo })
  if (view.kind === 'released') {
    return `<span class="blt-badge status-已批准" data-testid="public-state-${escapeHtml(app.applyNo)}">公开区展示 ${escapeHtml(view.versionCode)} 正文</span>
      <div class="blt-cell-muted" style="font-size:12px;margin-top:4px;">审批 ${escapeHtml(view.approvalNo ?? '')} 锁定该版</div>`
  }
  if (view.reason === 'withdrawn') {
    return `<span class="blt-badge status-已撤回" data-testid="public-state-${escapeHtml(app.applyNo)}">已停止展示（申请撤回）</span>`
  }
  if (view.reason === 'rereview') {
    return `<span class="blt-badge status-需再次审读" data-testid="public-state-${escapeHtml(app.applyNo)}">暂不释放（改到再次审读）</span>`
  }
  return `<span class="blt-badge status-待签发" data-testid="public-state-${escapeHtml(app.applyNo)}">暂不释放（审批待签发）</span>`
}

function renderApplications() {
  els.applicationsBody.innerHTML = bulletinStore.getState().applications.map((app) => {
    const approvalCell = app.approval
      ? `<span class="blt-badge status-${app.approval.decision === 'approved' ? '已批准' : '需再次审读'}">${app.approval.decision === 'approved' ? '原审批生效 · 批准公开' : '改到再次审读'}</span>
         <div class="blt-cell-muted" style="font-size:12px;margin-top:4px;font-family:ui-monospace,monospace;">${escapeHtml(app.approval.approvalNo)}</div>
         <div class="blt-cell-muted" style="font-size:12px;">${escapeHtml(app.approval.approver)} · ${fmtTime(app.approval.decidedAt)}</div>`
      : '<span class="blt-cell-muted">审批尚未签发</span>'

    const actions = []
    if (!app.acceptedAt && app.status !== '已撤回') {
      actions.push(`<button type="button" class="blt-btn small" data-action="accept-app" data-app="${escapeHtml(app.applyNo)}" data-testid="accept-${escapeHtml(app.applyNo)}">受理申请</button>`)
    }
    if (!app.approval && app.status !== '已撤回') {
      actions.push(`<button type="button" class="blt-btn small primary" data-action="approve-app" data-app="${escapeHtml(app.applyNo)}" data-testid="approve-${escapeHtml(app.applyNo)}">签发批准</button>`)
      actions.push(`<button type="button" class="blt-btn small warn" data-action="rereview-app" data-app="${escapeHtml(app.applyNo)}" data-testid="rereview-${escapeHtml(app.applyNo)}">改到再次审读</button>`)
    }
    if (app.status !== '已撤回') {
      actions.push(`<button type="button" class="blt-btn small danger" data-action="withdraw-app" data-app="${escapeHtml(app.applyNo)}" data-testid="withdraw-${escapeHtml(app.applyNo)}">撤回申请</button>`)
    } else {
      actions.push(`<span class="blt-cell-muted" style="font-size:12px;">已于 ${fmtTime(app.withdrawnAt)} 撤回</span>`)
    }
    actions.push(`<a class="blt-link-btn" href="/bulletin.html?app=${encodeURIComponent(app.applyNo)}" target="_blank" rel="noopener"
      data-testid="reopen-${escapeHtml(app.applyNo)}">重开公开简报 ↗</a>`)

    return `
      <tr data-testid="application-row-${escapeHtml(app.applyNo)}" data-apply-no="${escapeHtml(app.applyNo)}">
        <td><span class="cell-code">${escapeHtml(app.applyNo)}</span></td>
        <td><span class="blt-badge kind">${escapeHtml(bulletinStore.findVersion({ id: app.versionId })?.kind ?? '')}</span><span class="cell-code">${escapeHtml(app.versionCode)}</span></td>
        <td>${escapeHtml(app.applicant)}<div class="blt-cell-muted" style="font-size:12px;">${fmtTime(app.createdAt)}</div></td>
        <td><span class="blt-badge status-${app.status}" data-testid="app-status-${escapeHtml(app.applyNo)}">${escapeHtml(app.status)}</span>${app.acceptedAt ? `<div class="blt-cell-muted" style="font-size:12px;margin-top:4px;">已受理 ${fmtTime(app.acceptedAt)}</div>` : ''}</td>
        <td>${approvalCell}</td>
        <td>${publicBoundaryCell(app)}</td>
        <td><div class="blt-row-actions">${actions.join('')}</div></td>
      </tr>`
  }).join('') || `<tr><td colspan="7" class="blt-empty">暂无公开申请</td></tr>`
}

// ---------- 渲染：解密审查回执 ----------

function receiptCard(receipt) {
  const version = bulletinStore.findVersion({ id: receipt.versionId })
  const done = receipt.status === '已办结'
  const process = receipt.process.map((step) => `
    <li><span class="tl-at">${fmtTime(step.at)}</span><span class="tl-action">${escapeHtml(step.action)}</span>${escapeHtml(step.actor)}${step.detail ? ` · ${escapeHtml(step.detail)}` : ''}</li>
  `).join('')

  const reviewArea = done
    ? `<div class="blt-conclusion-box" data-testid="receipt-conclusion-${escapeHtml(receipt.versionCode)}">
         <strong>审查办结：</strong>${escapeHtml(receipt.conclusion || '')}<br />
         审查员 ${escapeHtml(receipt.reviewer || '—')} · ${fmtTime(receipt.completedAt)}
       </div>
       <ul class="blt-timeline" data-testid="receipt-process-${escapeHtml(receipt.versionCode)}">${process}</ul>`
    : `<div class="blt-review-form">
         <input type="text" id="review-conclusion-${escapeHtml(receipt.versionCode)}" data-testid="review-conclusion-${escapeHtml(receipt.versionCode)}"
           placeholder="审查结论：核对目录与实际备注后填写，如「A-01 目录与备注核对无误，同意公开」" />
         <button type="button" class="blt-btn primary" data-action="execute-review" data-ref="${escapeHtml(receipt.receiptNo)}" data-code="${escapeHtml(receipt.versionCode)}"
           data-testid="execute-review-${escapeHtml(receipt.versionCode)}">执行审查</button>
       </div>`

  return `
    <article class="blt-receipt ${done ? 'done' : ''}" data-testid="receipt-card-${escapeHtml(receipt.versionCode)}" data-receipt-no="${escapeHtml(receipt.receiptNo)}">
      <header class="blt-receipt-head">
        <span class="blt-receipt-no">${escapeHtml(receipt.receiptNo)}</span>
        <span class="blt-badge kind">${escapeHtml(version?.kind ?? receipt.versionCode)}</span>
        <span class="cell-code">版本 ${escapeHtml(receipt.versionCode)}</span>
        <span class="blt-badge status-${receipt.status}">${escapeHtml(receipt.status)}</span>
        <span class="blt-cell-muted" style="font-size:12px;margin-left:auto;">送审 ${escapeHtml(receipt.submittedBy)} · ${fmtTime(receipt.createdAt)}</span>
      </header>
      <div class="blt-receipt-grid">
        <div class="blt-receipt-col">
          <h4>📄 该版目录正文（送审快照）<span class="blt-badge lock">可含加粗格式</span></h4>
          <div class="blt-article" data-body-slot="${escapeHtml(receipt.receiptNo)}" data-testid="receipt-body-${escapeHtml(receipt.versionCode)}"></div>
        </div>
        <div class="blt-receipt-col">
          <h4>🔒 实际编目复核备注（仅内审可读）</h4>
          <div class="blt-notes" data-testid="receipt-notes-${escapeHtml(receipt.versionCode)}">${escapeHtml(receipt.notes || '（无备注）')}</div>
        </div>
      </div>
      ${reviewArea}
    </article>`
}

function renderTrace() {
  const keyword = ui.reviewKeyword.trim()
  if (!keyword) {
    els.tracePanel.innerHTML = ''
    return
  }
  const trace = bulletinStore.queryOriginalNumber(keyword)
  const timeline = trace.timeline.map((step) => `
    <li><span class="tl-at">${fmtTime(step.at)}</span><span class="tl-action">${escapeHtml(step.action)}</span>${escapeHtml(step.actor)}${step.detail ? ` · ${escapeHtml(step.detail)}` : ''}</li>
  `).join('')
  els.tracePanel.innerHTML = `
    <div class="blt-card" style="box-shadow:none;background:#fbfdfb;" data-testid="trace-result" data-keyword="${escapeHtml(keyword)}">
      <div class="blt-search-result-meta">按原编号 <strong>「${escapeHtml(keyword)}」</strong> 检索到：${trace.versions.length} 个版本、${trace.receipts.length} 张回执、${trace.applications.length} 份申请。</div>
      <ul class="blt-timeline" data-testid="trace-timeline">${timeline || '<li>未找到相关审读过程</li>'}</ul>
    </div>`
}

function renderReviews() {
  const keyword = ui.reviewKeyword.trim()
  let receipts = bulletinStore.getState().receipts.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  if (keyword) {
    receipts = bulletinStore.queryOriginalNumber(keyword).receipts
  }
  els.reviewList.innerHTML = receipts.map(receiptCard).join('') || `<div class="blt-empty blt-card">没有匹配的审读回执</div>`
  // 正文快照走统一净化渲染器，保证回执里的目录同样只保留允许格式。
  $$('[data-body-slot]', els.reviewList).forEach((slot) => {
    const receipt = bulletinStore.getReceipt(slot.dataset.bodySlot)
    if (receipt) renderBulletin(slot, receipt.bodyHtml)
  })
  renderTrace()
}

// ---------- 渲染：事件日志 ----------

function renderEvents() {
  const events = bulletinStore.getState().events.slice().reverse()
  els.eventLog.innerHTML = events.map((ev) => `
    <div class="blt-event-item" data-testid="event-${escapeHtml(ev.id)}">
      <span class="ev-at">${fmtTime(ev.at)}</span>${escapeHtml(ev.message)}
    </div>`).join('')
}

function renderAll() {
  renderVersions()
  renderApplications()
  renderReviews()
  renderEvents()
  // 把两版审读回执同步到编目台「解密审查」模块（内部可见，公开页不读该数据）。
  try {
    syncDeclassifyMirror(bulletinStore.getState())
  } catch (error) {
    console.warn('解密审查镜像同步失败', error)
  }
}

// ---------- 动作 ----------

async function handleSave() {
  const code = els.code.value.trim()
  const result = bulletinStore.saveVersion({
    bulletinId: bulletinStore.getBulletin()?.id,
    code,
    kind: els.kind.value,
    title: els.title.value.trim(),
    bodyHtml: els.draft.value,
    notes: els.notes.value,
    author: els.author.value.trim(),
  })
  setMessage(result.message, result.ok ? 'ok' : 'error')
  if (!result.ok) return
  ui.editingCode = code
  try { localStorage.setItem('field-bulletin', els.draft.value) } catch { /* ignore */ }
  syncPreview()
  renderAll()
}

document.addEventListener('click', (event) => {
  const trigger = event.target.closest('[data-action]')
  if (!trigger) return
  const action = trigger.dataset.action

  if (action === 'edit-version') {
    loadVersionIntoEditor(trigger.dataset.code)
    els.editorSection?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    setMessage(`已载入版本 ${trigger.dataset.code} 到编辑台`, 'ok')
    return
  }

  if (action === 'submit-review') {
    const result = bulletinStore.submitVersionForReview({ code: trigger.dataset.code, actor: els.author.value })
    setMessage(result.message, result.ok ? 'ok' : 'error')
    renderAll()
    return
  }

  if (action === 'accept-app') {
    const result = bulletinStore.acceptApplication(trigger.dataset.app, '受理岗')
    setMessage(result.message, result.ok ? 'ok' : 'error')
    renderAll()
    return
  }

  if (action === 'approve-app') {
    const result = bulletinStore.decideApplication(trigger.dataset.app, 'approved', { approver: els.approver.value })
    setMessage(result.message, result.ok ? 'ok' : 'error')
    renderAll()
    return
  }

  if (action === 'rereview-app') {
    const result = bulletinStore.decideApplication(trigger.dataset.app, 'rereview', { approver: els.approver.value })
    setMessage(result.message, result.ok ? 'ok' : 'error')
    renderAll()
    return
  }

  if (action === 'withdraw-app') {
    const result = bulletinStore.withdrawApplication(trigger.dataset.app)
    setMessage(result.message, result.ok ? 'ok' : 'error')
    renderAll()
    return
  }

  if (action === 'reopen-app') {
    // 记录「从旧申请重开」，但不阻止浏览器打开公开页；数据层保证不新建申请。
    bulletinStore.reopenApplication(trigger.dataset.app)
    renderAll()
    return
  }

  if (action === 'execute-review') {
    const conclusionInput = $(`#review-conclusion-${CSS.escape(trigger.dataset.code)}`)
    const conclusion = conclusionInput?.value ?? ''
    const result = bulletinStore.executeReceiptReview(trigger.dataset.ref, {
      conclusion,
      reviewer: els.reviewer.value,
    })
    setMessage(result.message, result.ok ? 'ok' : 'error')
    renderAll()
    return
  }
})

// ---------- 表单与工具按钮 ----------

$('#application-form').addEventListener('submit', (event) => {
  event.preventDefault()
  const result = bulletinStore.submitPublicApplication({
    code: els.appVersion.value,
    applicant: els.applicant.value.trim(),
  })
  setMessage(result.message, result.ok ? 'ok' : 'error')
  renderAll()
})

$('#bold-btn').addEventListener('click', () => wrapSelection('strong'))
$('#italic-btn').addEventListener('click', () => wrapSelection('em'))
$('#save').addEventListener('click', handleSave)
$('#save-new').addEventListener('click', handleSave)
$('#load-default').addEventListener('click', () => {
  els.draft.value = '<p>北岭步道开放</p><p><strong>加粗标题示例</strong>：正文常规格式可正常显示。</p>'
  syncPreview()
  setMessage('已填入示例正文，可继续编辑后保存', 'ok')
})
$('#reset-scenario').addEventListener('click', () => {
  bulletinStore.resetScenario()
  ui.reviewKeyword = ''
  els.receiptSearch.value = ''
  loadVersionIntoEditor('A-01')
  renderAll()
  setMessage('已重置为标准场景：A-01 申请待签发、B-02 已送审、两版回执待审查', 'ok')
})

els.draft.addEventListener('input', syncPreview)
els.code.addEventListener('input', syncPreview)

$('#receipt-query').addEventListener('click', () => {
  ui.reviewKeyword = els.receiptSearch.value.trim()
  renderReviews()
})
$('#receipt-show-all').addEventListener('click', () => {
  ui.reviewKeyword = ''
  els.receiptSearch.value = ''
  renderReviews()
})
els.receiptSearch.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    ui.reviewKeyword = els.receiptSearch.value.trim()
    renderReviews()
  }
})

// 跨标签页数据同步（例如公开页/另一编辑台写入）。
window.addEventListener('storage', (event) => {
  if (event.key === 'archive-bulletin:state:v1') {
    bulletinStore.reload()
    renderAll()
  }
})

bulletinStore.subscribe(renderAll)

// ---------- 初始化 ----------

loadVersionIntoEditor(ui.editingCode)
renderAll()
setMessage('已载入 A-01 原版场景：公开申请 PUB-A-01 待签发，B-02 新版已送审', 'ok')
