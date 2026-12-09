import { createSeedState } from './seed'
import type {
  ActionOutcome,
  ApprovalDecision,
  BulletinState,
  BulletinVersion,
  OriginalNumberTrace,
  PublicApplication,
  PublicQuery,
  PublicView,
  ReviewReceipt,
} from './types'

/**
 * 档案简报本地数据层（框架无关）：
 * localStorage 持久化 + 内存兜底；所有页面（编辑台 desk.js、公开页 bulletin-public.js、
 * 单元测试）共用同一套状态规则，公开展示边界只由 resolvePublicView 决定。
 */

export const BULLETIN_STORAGE_KEY = 'archive-bulletin:state:v1'
/** 旧版现场简报使用的单一草稿键，保留只读迁移/镜像兼容。 */
export const LEGACY_DRAFT_KEY = 'field-bulletin'

export interface KvStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export class MemoryStorage implements KvStorage {
  private map = new Map<string, string>()
  getItem(key: string): string | null {
    return this.map.has(key) ? (this.map.get(key) as string) : null
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value)
  }
  removeItem(key: string): void {
    this.map.delete(key)
  }
}

function browserStorage(): KvStorage | null {
  try {
    if (typeof globalThis !== 'undefined' && (globalThis as { localStorage?: KvStorage }).localStorage) {
      return (globalThis as { localStorage: KvStorage }).localStorage
    }
  } catch {
    // 某些沙箱禁止访问 localStorage，退化为内存。
  }
  return null
}

function nowIso(): string {
  return new Date().toISOString()
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

export interface SaveVersionInput {
  bulletinId?: string
  versionId?: string
  code: string
  kind?: string
  title?: string
  bodyHtml: string
  notes: string
  author?: string
}

export interface SubmitApplicationInput {
  bulletinId?: string
  versionId?: string
  code?: string
  applicant?: string
  applyNo?: string
}

export interface ReviewDecisionInput {
  conclusion?: string
  reviewer?: string
}

type Listener = () => void

export class BulletinStore {
  private storage: KvStorage
  private state: BulletinState
  private listeners = new Set<Listener>()

  constructor(storage?: KvStorage) {
    this.storage = storage ?? browserStorage() ?? new MemoryStorage()
    this.state = this.load()
  }

  // ---------- 持久化 ----------

  private load(): BulletinState {
    const raw = this.storage.getItem(BULLETIN_STORAGE_KEY)
    if (!raw) {
      const seeded = createSeedState()
      this.persist(seeded)
      return seeded
    }
    try {
      const parsed = JSON.parse(raw) as BulletinState
      if (!parsed || parsed.schema !== 1 || !Array.isArray(parsed.versions) || !Array.isArray(parsed.applications)) {
        const seeded = createSeedState()
        this.persist(seeded)
        return seeded
      }
      return { ...createSeedState(), ...parsed, seq: { ...createSeedState().seq, ...(parsed.seq ?? {}) } }
    } catch {
      const seeded = createSeedState()
      this.persist(seeded)
      return seeded
    }
  }

  private persist(next: BulletinState = this.state): void {
    this.state = next
    try {
      this.storage.setItem(BULLETIN_STORAGE_KEY, JSON.stringify(next))
    } catch {
      // 存储不可用时仍保留内存状态，当前会话内流程可用。
    }
  }

  /** 从 localStorage 重新读取（跨标签页 storage 事件 / 外部写入后调用）。 */
  reload(): BulletinState {
    this.state = this.load()
    this.emit()
    return this.state
  }

  getState(): BulletinState {
    return this.state
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }

  private emit(): void {
    this.listeners.forEach((fn) => {
      try {
        fn()
      } catch {
        // 单个渲染订阅失败不影响数据层。
      }
    })
  }

  private commit(mutate: (draft: BulletinState) => void): BulletinState {
    const next = clone(this.state)
    mutate(next)
    this.persist(next)
    this.emit()
    return next
  }

  /** 恢复标准 A-01/B-02 测试场景。 */
  resetScenario(): BulletinState {
    const seeded = createSeedState()
    this.persist(seeded)
    this.emit()
    return seeded
  }

  /** 清空简报数据（下次读取会重新播种）。 */
  clear(): void {
    try {
      this.storage.removeItem(BULLETIN_STORAGE_KEY)
    } catch {
      // ignore
    }
    this.state = createSeedState()
    this.persist(this.state)
    this.emit()
  }

  // ---------- 查询选择器 ----------

  getBulletin(bulletinId?: string) {
    const id = bulletinId ?? this.state.bulletins[0]?.id
    return this.state.bulletins.find((b) => b.id === id) ?? this.state.bulletins[0]
  }

  findVersion(selector: { versionId?: string; code?: string }): BulletinVersion | undefined {
    if (selector.versionId) {
      const byId = this.state.versions.find((v) => v.id === selector.versionId)
      if (byId) return byId
    }
    if (selector.code) {
      const code = selector.code.trim()
      return this.state.versions.find((v) => v.code === code)
        ?? this.state.versions.find((v) => v.code.replace(/\s/g, '').toLowerCase() === code.replace(/\s/g, '').toLowerCase())
    }
    return undefined
  }

  findApplication(applyNo: string): PublicApplication | undefined {
    const key = applyNo.trim()
    return this.state.applications.find((a) => a.applyNo === key)
      ?? this.state.applications.find((a) => a.applyNo.replace(/\s/g, '').toLowerCase() === key.replace(/\s/g, '').toLowerCase())
  }

  getReceipt(receiptNoOrCode: string): ReviewReceipt | undefined {
    const key = receiptNoOrCode.trim()
    return this.state.receipts.find((r) => r.receiptNo === key)
      ?? this.state.receipts.find((r) => r.versionCode === key)
      ?? [...this.state.receipts].reverse().find((r) => r.versionCode.toLowerCase() === key.toLowerCase())
  }

  // ---------- 编辑台：目录版本保存（正文 / 复核备注分离落盘） ----------

  saveVersion(input: SaveVersionInput): ActionOutcome<BulletinVersion> {
    const code = input.code?.trim()
    const bodyHtml = input.bodyHtml ?? ''
    if (!code) return { ok: false, message: '请填写版本编号（如 A-01）' }
    if (!bodyHtml.trim()) return { ok: false, message: '简报正文不能为空' }
    const author = input.author?.trim() || '编目员'
    const bulletin = this.getBulletin(input.bulletinId)
    if (!bulletin) return { ok: false, message: '简报不存在，请先建档' }

    let saved: BulletinVersion | undefined
    this.commit((draft) => {
      let version = input.versionId ? draft.versions.find((v) => v.id === input.versionId) : undefined
      if (!version) version = draft.versions.find((v) => v.bulletinId === bulletin.id && v.code === code)
      const at = nowIso()
      if (version) {
        version.code = code
        version.kind = input.kind?.trim() || version.kind || (code === 'A-01' ? '原版' : '修订版')
        version.title = input.title?.trim() || version.title
        version.bodyHtml = bodyHtml
        version.notes = input.notes ?? ''
        version.author = author
        version.savedAt = at
        saved = version
        draft.events.push(this.event(draft, 'save', `保存目录版本 ${code}（正文与复核备注已分别留存）`, code))
      } else {
        draft.seq.version += 1
        const created: BulletinVersion = {
          id: `V-${String(draft.seq.version).padStart(3, '0')}`,
          bulletinId: bulletin.id,
          code,
          kind: input.kind?.trim() || (draft.versions.length === 0 ? '原版' : '新版'),
          title: input.title?.trim() || `${bulletin.title}（${code}）`,
          bodyHtml,
          notes: input.notes ?? '',
          author,
          createdAt: at,
          savedAt: at,
          reviewStatus: '草稿',
        }
        draft.versions.push(created)
        saved = created
        draft.events.push(this.event(draft, 'save', `新建并保存目录版本 ${code}，复核备注单独留存`, code))
      }
    })
    return { ok: true, message: `版本 ${code} 已保存：公开正文与编目复核备注分开存储`, data: saved }
  }

  // ---------- 送审：生成档案审读回执（按版本快照目录与实际备注） ----------

  submitVersionForReview(selector: { versionId?: string; code?: string; actor?: string }): ActionOutcome<ReviewReceipt> {
    const version = this.findVersion(selector)
    if (!version) return { ok: false, message: '未找到要送审的目录版本' }

    const openReceipt = this.state.receipts.find((r) => r.versionId === version.id && r.status === '待审查')
    if (openReceipt) {
      return {
        ok: true,
        duplicated: true,
        message: `版本 ${version.code} 的审读回执 ${openReceipt.receiptNo} 已在解密审查工作台，请勿重复送审`,
        data: openReceipt,
      }
    }

    let receipt: ReviewReceipt | undefined
    this.commit((draft) => {
      const v = draft.versions.find((item) => item.id === version.id) as BulletinVersion
      draft.seq.receipt += 1
      const round = draft.receipts.filter((r) => r.versionId === v.id).length
      const receiptNo = round === 0 ? `SHD-${v.code}` : `SHD-${v.code}-R${round + 1}`
      const at = nowIso()
      const created: ReviewReceipt = {
        id: `RCP-${String(draft.seq.receipt).padStart(3, '0')}`,
        receiptNo,
        bulletinId: v.bulletinId,
        versionId: v.id,
        versionCode: v.code,
        bodyHtml: v.bodyHtml,
        notes: v.notes,
        submittedBy: selector.actor?.trim() || v.author,
        createdAt: at,
        status: '待审查',
        process: [
          { at, action: '送交审读', actor: selector.actor?.trim() || v.author, detail: `档案审读回执 ${receiptNo} 送达解密审查` },
        ],
      }
      draft.receipts.push(created)
      receipt = created
      v.reviewStatus = '待审读'
      v.receiptNo = receiptNo
      v.submittedAt = at
      draft.events.push(this.event(draft, 'submit-review', `${v.code} 送交解密审查，回执 ${receiptNo}（含该版目录与实际复核备注）`, receiptNo))
    })
    return { ok: true, message: `版本 ${version.code} 已送审，档案审读回执 ${receipt?.receiptNo} 已生成`, data: receipt }
  }

  // ---------- 公开申请 ----------

  submitPublicApplication(input: SubmitApplicationInput): ActionOutcome<PublicApplication> {
    const version = this.findVersion({ versionId: input.versionId, code: input.code })
    if (!version) return { ok: false, message: '请先选择要申请公开的目录版本' }
    const applicant = input.applicant?.trim() || '经办员'

    const active = this.state.applications.find(
      (a) => a.versionId === version.id && a.status !== '已撤回',
    )
    if (active) {
      return {
        ok: true,
        duplicated: true,
        message: `版本 ${version.code} 已有公开申请 ${active.applyNo}（${active.status}），不能重复受理`,
        data: active,
      }
    }

    let application: PublicApplication | undefined
    this.commit((draft) => {
      const v = draft.versions.find((item) => item.id === version.id) as BulletinVersion
      draft.seq.application += 1
      const baseNo = `PUB-${v.code}`
      const applyNo = input.applyNo?.trim() || (draft.applications.some((a) => a.applyNo === baseNo)
        ? `${baseNo}-${draft.seq.application}`
        : baseNo)
      const at = nowIso()
      const created: PublicApplication = {
        id: `APL-${String(draft.seq.application).padStart(3, '0')}`,
        applyNo,
        bulletinId: v.bulletinId,
        versionId: v.id,
        versionCode: v.code,
        applicant,
        createdAt: at,
        status: '待签发',
        approval: null,
        reopenCount: 0,
        visitCount: 0,
      }
      draft.applications.push(created)
      application = created
      draft.events.push(this.event(draft, 'application', `${applicant} 提交 ${v.code} 的公开申请 ${applyNo}，已发出、等待审查人签发`, applyNo))
    })
    return { ok: true, message: `公开申请 ${application?.applyNo} 已发出，等待审批签发`, data: application }
  }

  /** 受理登记：同一申请重复受理只返回原记录，不产生新流程。 */
  acceptApplication(applyNo: string, actor = '受理岗'): ActionOutcome<PublicApplication> {
    const app = this.findApplication(applyNo)
    if (!app) return { ok: false, message: `没有找到公开申请 ${applyNo}` }
    if (app.acceptedAt) {
      return { ok: true, duplicated: true, message: `申请 ${app.applyNo} 已受理，不能重复受理`, data: app }
    }
    this.commit((draft) => {
      const target = draft.applications.find((a) => a.applyNo === app.applyNo) as PublicApplication
      target.acceptedAt = nowIso()
      draft.events.push(this.event(draft, 'accept', `${actor} 受理公开申请 ${target.applyNo}`, target.applyNo))
    })
    return { ok: true, message: `申请 ${app.applyNo} 已受理`, data: this.findApplication(app.applyNo) }
  }

  /**
   * 审查人签发：
   * - approved：原审批有效，旧申请重开公开简报时只释放该申请锁定的原版正文；
   * - rereview：需要改到再次审读，申请仍可查询，但本次正文暂不释放。
   * 已签发的申请重复调用不会生成第二份审批。
   */
  decideApplication(
    applyNo: string,
    decision: ApprovalDecision,
    opts: { approver?: string; note?: string } = {},
  ): ActionOutcome<PublicApplication> {
    const app = this.findApplication(applyNo)
    if (!app) return { ok: false, message: `没有找到公开申请 ${applyNo}` }
    if (app.status === '已撤回') return { ok: false, message: `申请 ${app.applyNo} 已撤回，不能签发` }
    if (app.approval) {
      return {
        ok: true,
        duplicated: true,
        message: `申请 ${app.applyNo} 的审批 ${app.approval.approvalNo} 已经签发，不能重复提交`,
        data: app,
      }
    }
    const approver = opts.approver?.trim() || '审查人'
    let updated: PublicApplication | undefined
    this.commit((draft) => {
      const target = draft.applications.find((a) => a.applyNo === app.applyNo) as PublicApplication
      const version = draft.versions.find((v) => v.id === target.versionId)
      draft.seq.approval += 1
      const approvalNo = `APR-${target.versionCode}-${String(draft.seq.approval).padStart(2, '0')}`
      const at = nowIso()
      target.approval = {
        approvalNo,
        decision,
        approver,
        note: opts.note?.trim() || (decision === 'approved' ? '目录与备注边界核验通过，同意按该版本公开' : '新版目录送达，需改到再次审读，本次暂不释放'),
        decidedAt: at,
        bodySnapshot: version?.bodyHtml ?? '',
        effective: decision === 'approved',
      }
      target.status = decision === 'approved' ? '已批准' : '需再次审读'
      updated = target
      draft.events.push(this.event(
        draft,
        'approval',
        decision === 'approved'
          ? `${approver} 签发审批 ${approvalNo}：${target.versionCode} 原审批生效，公开简报仅展示该版正文`
          : `${approver} 对申请 ${target.applyNo} 作出「改到再次审读」决定（审批 ${approvalNo}），本次正文暂不释放`,
        target.applyNo,
      ))
    })
    return {
      ok: true,
      message: decision === 'approved'
        ? `审批已签发（${updated?.approval?.approvalNo}）：公开区将只展示 ${app.versionCode} 原版正文`
        : `已决定改到再次审读：${app.applyNo} 仍可查询，本次正文暂不释放`,
      data: updated,
    }
  }

  /** 撤回同一次公开申请：即使先前批准过，公开区也立即停止展示。 */
  withdrawApplication(applyNo: string, reason?: string, actor = '经办员'): ActionOutcome<PublicApplication> {
    const app = this.findApplication(applyNo)
    if (!app) return { ok: false, message: `没有找到公开申请 ${applyNo}` }
    if (app.status === '已撤回') {
      return { ok: true, duplicated: true, message: `申请 ${app.applyNo} 已撤回，公开区已停止展示`, data: app }
    }
    this.commit((draft) => {
      const target = draft.applications.find((a) => a.applyNo === app.applyNo) as PublicApplication
      target.status = '已撤回'
      target.withdrawnAt = nowIso()
      target.withdrawReason = reason?.trim() || `${actor} 撤回公开申请`
      if (target.approval) target.approval.effective = false
      draft.events.push(this.event(draft, 'withdraw', `${actor} 撤回公开申请 ${target.applyNo}：先前批准的 ${target.versionCode} 目录停止公开展示`, target.applyNo))
    })
    return { ok: true, message: `申请 ${app.applyNo} 已撤回，公开简报不再展示该目录`, data: this.findApplication(app.applyNo) }
  }

  /** 从旧申请重开公开简报：只读取既有审批，绝不新建申请或重复受理。 */
  reopenApplication(applyNo: string): ActionOutcome<PublicApplication> & { url?: string } {
    const app = this.findApplication(applyNo)
    if (!app) return { ok: false, message: `没有找到公开申请 ${applyNo}` }
    this.commit((draft) => {
      const target = draft.applications.find((a) => a.applyNo === app.applyNo) as PublicApplication
      target.reopenCount += 1
      draft.events.push(this.event(draft, 'reopen', `从旧申请 ${target.applyNo} 重开公开简报，凭既有${target.approval ? `审批 ${target.approval.approvalNo}` : '申请流程'}继续办理，未重复受理`, target.applyNo))
    })
    return {
      ok: true,
      message: `已从旧申请 ${app.applyNo} 重开：沿用原审批边界，不重复受理`,
      data: this.findApplication(app.applyNo),
      url: `/bulletin.html?app=${encodeURIComponent(app.applyNo)}`,
    }
  }

  /** 公开页实际打开时记录一次访问（不产生申请/受理）。 */
  notePublicVisit(applyNo?: string): void {
    if (!applyNo) return
    const app = this.findApplication(applyNo)
    if (!app) return
    this.commit((draft) => {
      const target = draft.applications.find((a) => a.applyNo === app.applyNo)
      if (target) target.visitCount += 1
    })
  }

  // ---------- 解密审查工作台：按回执分别核对并执行审查 ----------

  executeReceiptReview(receiptNoOrCode: string, input: ReviewDecisionInput = {}): ActionOutcome<ReviewReceipt> {
    const receipt = this.getReceipt(receiptNoOrCode)
    if (!receipt) return { ok: false, message: `没有找到编号为 ${receiptNoOrCode} 的审读回执` }
    if (receipt.status === '已办结') {
      return { ok: true, duplicated: true, message: `回执 ${receipt.receiptNo}（${receipt.versionCode}）审查已办结，可按原编号查询过程`, data: receipt }
    }
    const reviewer = input.reviewer?.trim() || '解密审查员'
    const conclusion = input.conclusion?.trim() || '已核对该版目录与实际复核备注，审查办结'
    let updated: ReviewReceipt | undefined
    this.commit((draft) => {
      const target = draft.receipts.find((r) => r.id === receipt.id) as ReviewReceipt
      const at = nowIso()
      target.status = '已办结'
      target.conclusion = conclusion
      target.reviewer = reviewer
      target.completedAt = at
      target.process.push({ at, action: '执行审查', actor: reviewer, detail: `结论：${conclusion}` })
      const version = draft.versions.find((v) => v.id === target.versionId)
      if (version) {
        version.reviewStatus = '已办结'
        version.reviewConclusion = conclusion
        version.reviewedBy = reviewer
        version.completedAt = at
      }
      updated = target
      draft.events.push(this.event(draft, 'review', `解密审查办结回执 ${target.receiptNo}（版本 ${target.versionCode}）：${conclusion}`, target.receiptNo))
    })
    return { ok: true, message: `回执 ${receipt.receiptNo}（${receipt.versionCode}）已执行审查并办结`, data: updated }
  }

  /** 按原编号（版本号 / 回执号 / 申请号）查询完整审读过程，办结记录仍可查到。 */
  queryOriginalNumber(keyword: string): OriginalNumberTrace {
    const key = keyword.trim()
    const norm = key.replace(/\s/g, '').toLowerCase()
    const versions = this.state.versions.filter(
      (v) => v.code.replace(/\s/g, '').toLowerCase() === norm
        || v.code.toLowerCase().includes(norm)
        || v.title.includes(key),
    )
    const receipts = this.state.receipts.filter(
      (r) => r.receiptNo.replace(/\s/g, '').toLowerCase().includes(norm)
        || r.versionCode.replace(/\s/g, '').toLowerCase().includes(norm),
    )
    const applications = this.state.applications.filter(
      (a) => a.applyNo.replace(/\s/g, '').toLowerCase().includes(norm)
        || a.versionCode.replace(/\s/g, '').toLowerCase().includes(norm),
    )
    const timeline = receipts
      .flatMap((r) => r.process)
      .concat(
        this.state.events
          .filter((e) => e.ref && (e.ref.replace(/\s/g, '').toLowerCase().includes(norm) || key && e.message.includes(key)))
          .map((e) => ({ at: e.at, action: this.eventActionLabel(e.kind), actor: '流程', detail: e.message })),
      )
      .sort((a, b) => a.at.localeCompare(b.at))
    return { keyword: key, versions, receipts, applications, timeline }
  }

  private eventActionLabel(kind: BulletinState['events'][number]['kind']): string {
    const map: Record<string, string> = {
      save: '保存目录',
      'submit-review': '送交审读',
      application: '提交公开申请',
      accept: '受理',
      approval: '审批签发',
      withdraw: '撤回申请',
      review: '执行审查',
      reopen: '重开公开简报',
      reset: '重置场景',
    }
    return map[kind] ?? kind
  }

  private event(draft: BulletinState, kind: BulletinState['events'][number]['kind'], message: string, ref?: string) {
    draft.seq.event += 1
    return {
      id: `EVT-${String(draft.seq.event).padStart(3, '0')}`,
      at: nowIso(),
      kind,
      message,
      ref,
    }
  }

  // ---------- 公开展示边界（唯一出口） ----------

  resolvePublicView(query: PublicQuery): PublicView {
    const appKey = query.app ?? query.apply ?? query.applyNo ?? query.application

    if (appKey && appKey.trim()) {
      const app = this.findApplication(appKey)
      if (!app) {
        return {
          kind: 'pending',
          reason: 'not-found',
          message: `未找到编号为 ${appKey} 的公开申请或对应简报。`,
        }
      }
      const bulletin = this.getBulletin(app.bulletinId)
      if (app.status === '已撤回') {
        return {
          kind: 'pending',
          reason: 'withdrawn',
          message: `公开申请 ${app.applyNo} 已撤回，先前批准的 ${app.versionCode} 目录已停止公开展示。`,
          applyNo: app.applyNo,
          versionCode: app.versionCode,
          application: app,
        }
      }
      if (app.approval?.decision === 'approved' && app.approval.effective && app.status === '已批准') {
        return this.releasedView(app, app.approval.approvalNo, app.approval.decidedAt, bulletin?.title)
      }
      if (app.approval?.decision === 'rereview' || app.status === '需再次审读') {
        return {
          kind: 'pending',
          reason: 'rereview',
          message: `申请 ${app.applyNo} 对应目录需改到再次审读；原申请仍可查询，但本次正文暂不释放。`,
          applyNo: app.applyNo,
          versionCode: app.versionCode,
          application: app,
        }
      }
      return {
        kind: 'pending',
        reason: 'no-approval',
        message: `申请 ${app.applyNo}（版本 ${app.versionCode}）已发出，审批尚未签发，本次正文暂不释放。`,
        applyNo: app.applyNo,
        versionCode: app.versionCode,
        application: app,
      }
    }

    // 直接按简报/版本访问：只放行存在「有效原审批」的版本。
    const bulletinId = query.bulletin ?? query.id
    const code = query.version ?? query.code
    const approved = this.state.applications
      .filter((a) => a.status === '已批准' && a.approval?.decision === 'approved' && a.approval.effective)
      .filter((a) => (bulletinId ? a.bulletinId === bulletinId : true))
      .filter((a) => (code ? a.versionCode.replace(/\s/g, '').toLowerCase() === code.trim().replace(/\s/g, '').toLowerCase() : true))
      .sort((a, b) => (b.approval?.decidedAt ?? '').localeCompare(a.approval?.decidedAt ?? ''))
    const app = approved[0]
    if (app) {
      const bulletin = this.getBulletin(app.bulletinId)
      return this.releasedView(app, app.approval?.approvalNo, app.approval?.decidedAt, bulletin?.title)
    }

    const pendingApp = this.state.applications
      .filter((a) => a.status !== '已撤回')
      .filter((a) => (bulletinId ? a.bulletinId === bulletinId : true))
      .filter((a) => (code ? a.versionCode === code : true))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]
    if (pendingApp) {
      if (pendingApp.status === '需再次审读') {
        return { kind: 'pending', reason: 'rereview', message: `版本 ${pendingApp.versionCode} 需改到再次审读，本次正文暂不释放。`, applyNo: pendingApp.applyNo, versionCode: pendingApp.versionCode, application: pendingApp }
      }
      return { kind: 'pending', reason: 'no-approval', message: `版本 ${pendingApp.versionCode} 的公开审批尚未签发，本次正文暂不释放。`, applyNo: pendingApp.applyNo, versionCode: pendingApp.versionCode, application: pendingApp }
    }
    return { kind: 'pending', reason: 'no-released-version', message: '当前没有经有效审批放行的公开简报正文。' }
  }

  /** 构造公开 DTO：只取正文快照/当前正文，绝不复制 notes。 */
  private releasedView(app: PublicApplication, approvalNo: string | undefined, decidedAt: string | undefined, title?: string): PublicView {
    const version = this.state.versions.find((v) => v.id === app.versionId)
    const bodyHtml = app.approval?.bodySnapshot || version?.bodyHtml || ''
    return {
      kind: 'released',
      bulletinId: app.bulletinId,
      title: title ?? version?.title ?? '档案简报',
      versionId: app.versionId,
      versionCode: app.versionCode,
      applyNo: app.applyNo,
      approvalNo,
      bodyHtml,
      releasedAt: decidedAt ?? nowIso(),
    }
  }
}

/** 浏览器单例：desk.html 与 bulletin.html 同源共享 localStorage。 */
export const bulletinStore = new BulletinStore()

/** 供浏览器控制台 / 验收脚本调用的稳定 API。 */
export interface BulletinWindowApi {
  store: BulletinStore
  resolvePublicView: (query: PublicQuery) => PublicView
  saveVersion: BulletinStore['saveVersion']
  submitVersionForReview: BulletinStore['submitVersionForReview']
  submitPublicApplication: BulletinStore['submitPublicApplication']
  acceptApplication: BulletinStore['acceptApplication']
  decideApplication: BulletinStore['decideApplication']
  withdrawApplication: BulletinStore['withdrawApplication']
  reopenApplication: BulletinStore['reopenApplication']
  executeReceiptReview: BulletinStore['executeReceiptReview']
  queryOriginalNumber: BulletinStore['queryOriginalNumber']
  resetScenario: BulletinStore['resetScenario']
}

if (typeof window !== 'undefined') {
  const api: BulletinWindowApi = {
    store: bulletinStore,
    resolvePublicView: (query) => bulletinStore.resolvePublicView(query),
    saveVersion: (input) => bulletinStore.saveVersion(input),
    submitVersionForReview: (selector) => bulletinStore.submitVersionForReview(selector),
    submitPublicApplication: (input) => bulletinStore.submitPublicApplication(input),
    acceptApplication: (applyNo, actor) => bulletinStore.acceptApplication(applyNo, actor),
    decideApplication: (applyNo, decision, opts) => bulletinStore.decideApplication(applyNo, decision, opts),
    withdrawApplication: (applyNo, reason, actor) => bulletinStore.withdrawApplication(applyNo, reason, actor),
    reopenApplication: (applyNo) => bulletinStore.reopenApplication(applyNo),
    executeReceiptReview: (ref, input) => bulletinStore.executeReceiptReview(ref, input),
    queryOriginalNumber: (keyword) => bulletinStore.queryOriginalNumber(keyword),
    resetScenario: () => bulletinStore.resetScenario(),
  }
  ;(window as unknown as { ArchiveBulletin?: BulletinWindowApi }).ArchiveBulletin = api
}
