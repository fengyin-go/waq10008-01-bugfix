import { renderBulletin } from './bulletin.js'
import { bulletinStore } from '@/bulletin/store'

/**
 * 公开简报页：唯一的数据出口是 bulletinStore.resolvePublicView。
 * 已批准且审批仍有效 → 只渲染该旧申请绑定版本的正文（经 DOM 白名单净化）；
 * 待签发 / 改到再次审读 / 已撤回 / 不存在 → 只显示边界提示，绝不渲染正文或备注。
 */

const root = document.querySelector('#public-root')
const titleEl = document.querySelector('#pub-title')
const metaEl = document.querySelector('#pub-meta')

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function fmtDate(iso) {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' })
}

function readQuery() {
  const params = new URLSearchParams(window.location.search)
  return {
    app: params.get('app') ?? undefined,
    apply: params.get('apply') ?? undefined,
    applyNo: params.get('applyNo') ?? undefined,
    application: params.get('application') ?? undefined,
    bulletin: params.get('bulletin') ?? undefined,
    id: params.get('id') ?? undefined,
    version: params.get('version') ?? undefined,
    code: params.get('code') ?? undefined,
  }
}

function renderHold(view) {
  const icon = view.reason === 'withdrawn' ? '🚫' : view.reason === 'not-found' ? '🔍' : '⏳'
  const heading = view.reason === 'withdrawn'
    ? '该简报已停止公开展示'
    : view.reason === 'rereview'
      ? '本次正文暂不释放'
      : view.reason === 'not-found'
        ? '未找到公开简报'
        : '公开审批尚未签发'
  const ref = view.applyNo
    ? `<div class="pub-hold-ref" data-testid="hold-ref">申请编号 ${escapeHtml(view.applyNo)}${view.versionCode ? ` · 版本 ${escapeHtml(view.versionCode)}` : ''}</div>`
    : ''
  root.innerHTML = `
    <section class="pub-hold" id="release-hold" data-testid="release-hold" data-reason="${escapeHtml(view.reason)}">
      <div class="pub-hold-icon" aria-hidden="true">${icon}</div>
      <h2 data-testid="hold-heading">${escapeHtml(heading)}</h2>
      <p data-testid="hold-message">${escapeHtml(view.message)}</p>
      ${ref}
    </section>`
  titleEl.textContent = '档案简报 · 公开版'
  metaEl.innerHTML = view.versionCode ? `<span>目录版本 ${escapeHtml(view.versionCode)}</span>` : ''
}

function renderReleased(view) {
  titleEl.textContent = view.title
  metaEl.innerHTML = [
    `<span>目录版本 <strong>${escapeHtml(view.versionCode)}</strong></span>`,
    view.applyNo ? `<span>公开申请 ${escapeHtml(view.applyNo)}</span>` : '',
    view.approvalNo ? `<span>原审批 ${escapeHtml(view.approvalNo)}</span>` : '',
    view.releasedAt ? `<span>发布日期 ${escapeHtml(fmtDate(view.releasedAt))}</span>` : '',
  ].join('')

  root.innerHTML = `
    <article class="pub-article" id="published" data-testid="public-bulletin" aria-label="公开简报正文">
      <div class="pub-article-body" id="public-body" data-testid="public-body"></div>
      <div class="pub-seal">
        <span>档案部门编目发布</span>
        <span>版本 ${escapeHtml(view.versionCode)}${view.approvalNo ? ` · 审批 ${escapeHtml(view.approvalNo)}` : ''}</span>
      </div>
    </article>`
  const bodySlot = root.querySelector('[data-testid="public-body"]')
  // 二次边界：渲染器只放行常规格式标签，并丢弃任何内部备注节点。
  renderBulletin(bodySlot, view.bodyHtml)

  // 记录公开访问（不创建申请、不触发受理）。
  if (view.applyNo) bulletinStore.notePublicVisit(view.applyNo)
}

function render() {
  const view = bulletinStore.resolvePublicView(readQuery())
  if (view.kind === 'released') {
    renderReleased(view)
  } else {
    renderHold(view)
  }
  // 供验收脚本在页面内直接核对边界结果。
  window.__PUBLIC_VIEW__ = view
  document.documentElement.dataset.publicKind = view.kind
}

window.addEventListener('storage', (event) => {
  if (event.key === 'archive-bulletin:state:v1') {
    bulletinStore.reload()
    render()
  }
})

// 公开页只在加载与跨标签页数据变更时重绘；不在此订阅 store 提交，
// 因为渲染本身会记录一次公开访问（notePublicVisit 也是一次提交），避免回环。
render()
