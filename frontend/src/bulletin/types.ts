/**
 * 档案简报领域模型：
 * - 一个简报（Bulletin）下有多个目录版本（BulletinVersion，如 A-01 原版、B-02 新版）；
 * - 每个版本同时保存「公开正文 bodyHtml」与「编目复核备注 notes」，二者边界持久化分离；
 * - 公开申请（PublicApplication）绑定具体版本，审批（ApprovalRecord）决定该申请能否释放正文；
 * - 解密审查回执（ReviewReceipt）按版本留存送审时的目录快照与实际备注，供审查工作台办理。
 */

export type VersionReviewStatus = '草稿' | '待审读' | '已办结' | '退回重审'

export type ApplicationStatus = '待签发' | '已批准' | '需再次审读' | '已撤回'

export type ReceiptStatus = '待审查' | '已办结'

export type ApprovalDecision = 'approved' | 'rereview'

export interface ProcessStep {
  at: string
  action: string
  actor: string
  detail?: string
}

export interface Bulletin {
  id: string
  title: string
  createdAt: string
}

export interface BulletinVersion {
  id: string
  bulletinId: string
  /** 版本编号，如 A-01（原版）、B-02（新版） */
  code: string
  /** 版本说明，如 原版 / 新版 */
  kind: string
  title: string
  /** 公开简报正文（仅允许 p/strong/b/em/br 等常规格式的 HTML） */
  bodyHtml: string
  /** 编目复核备注：仅内审（解密审查工作台）可读，永不进入公开视图 */
  notes: string
  author: string
  createdAt: string
  savedAt: string
  reviewStatus: VersionReviewStatus
  receiptNo?: string
  submittedAt?: string
  reviewConclusion?: string
  reviewedBy?: string
  completedAt?: string
}

export interface ApprovalRecord {
  approvalNo: string
  decision: ApprovalDecision
  /** approved=原审批有效可释放原版；rereview=改到再次审读，暂不释放 */
  approver: string
  note?: string
  decidedAt: string
  /** 签发时锁定的公开正文快照，保证旧申请只看到原审批对应的原版正文 */
  bodySnapshot: string
  effective: boolean
}

export interface PublicApplication {
  id: string
  applyNo: string
  bulletinId: string
  versionId: string
  versionCode: string
  applicant: string
  createdAt: string
  status: ApplicationStatus
  acceptedAt?: string
  approval?: ApprovalRecord | null
  withdrawnAt?: string
  withdrawReason?: string
  reopenCount: number
  visitCount: number
}

export interface ReviewReceipt {
  id: string
  /** 档案审读回执编号，如 SHD-A-01 */
  receiptNo: string
  bulletinId: string
  versionId: string
  versionCode: string
  /** 送审时的目录正文快照（供核对） */
  bodyHtml: string
  /** 送审时的实际复核备注快照（仅内审） */
  notes: string
  submittedBy: string
  createdAt: string
  status: ReceiptStatus
  conclusion?: string
  reviewer?: string
  completedAt?: string
  process: ProcessStep[]
}

export interface WorkflowEvent {
  id: string
  at: string
  kind: 'save' | 'submit-review' | 'application' | 'accept' | 'approval' | 'withdraw' | 'review' | 'reopen' | 'reset'
  message: string
  ref?: string
}

export interface BulletinState {
  schema: 1
  bulletins: Bulletin[]
  versions: BulletinVersion[]
  applications: PublicApplication[]
  receipts: ReviewReceipt[]
  events: WorkflowEvent[]
  seq: {
    bulletin: number
    version: number
    application: number
    approval: number
    receipt: number
    event: number
  }
}

export interface ActionOutcome<T = undefined> {
  ok: boolean
  message: string
  data?: T
  duplicated?: boolean
}

/** 公开页面解析结果：released 分支故意不携带任何备注字段。 */
export type PublicView =
  | {
      kind: 'released'
      bulletinId: string
      title: string
      versionId: string
      versionCode: string
      applyNo?: string
      approvalNo?: string
      bodyHtml: string
      releasedAt: string
    }
  | {
      kind: 'pending'
      reason: 'no-approval' | 'rereview' | 'withdrawn' | 'not-found' | 'no-released-version'
      message: string
      applyNo?: string
      versionCode?: string
      application?: PublicApplication
    }

export interface PublicQuery {
  app?: string
  apply?: string
  applyNo?: string
  application?: string
  bulletin?: string
  id?: string
  version?: string
  code?: string
}

export interface OriginalNumberTrace {
  keyword: string
  versions: BulletinVersion[]
  receipts: ReviewReceipt[]
  applications: PublicApplication[]
  timeline: ProcessStep[]
}
