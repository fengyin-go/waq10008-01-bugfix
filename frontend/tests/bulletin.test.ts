import { describe, expect, it } from 'vitest'
import { BulletinStore, MemoryStorage, type KvStorage } from '@/bulletin/store'

function freshStore(): { store: BulletinStore; storage: KvStorage } {
  const storage = new MemoryStorage()
  return { store: new BulletinStore(storage), storage }
}

describe('档案简报公开展示边界', () => {
  it('播种场景：A-01 申请已发出但审批未签发，公开解析为暂不释放且不含正文', () => {
    const { store } = freshStore()
    const view = store.resolvePublicView({ app: 'PUB-A-01' })
    expect(view.kind).toBe('pending')
    if (view.kind === 'pending') {
      expect(view.reason).toBe('no-approval')
      expect(view.message).toContain('审批尚未签发')
    }
    const state = store.getState()
    const app = state.applications.find((a) => a.applyNo === 'PUB-A-01')!
    expect(app.status).toBe('待签发')
    expect(app.approval).toBeNull()
  })

  it('保存时正文与复核备注分离存储，公开 DTO 只含正文且无备注字段', () => {
    const { store } = freshStore()
    const result = store.saveVersion({
      code: 'C-09',
      title: '边界测试简报',
      bodyHtml: '<p>正常目录文字 <strong>加粗内容</strong></p>',
      notes: '绝密复核备注：行内编号错配，仅内审可见',
      author: '测试编目员',
    })
    expect(result.ok).toBe(true)
    const view = store.resolvePublicView({ code: 'C-09' })
    // 没有有效审批时不释放
    expect(view.kind).toBe('pending')

    const app = store.submitPublicApplication({ code: 'C-09', applicant: '经办员' }).data!
    store.decideApplication(app.applyNo, 'approved', { approver: '审查人' })
    const released = store.resolvePublicView({ app: app.applyNo })
    expect(released.kind).toBe('released')
    if (released.kind === 'released') {
      expect(released.bodyHtml).toContain('<strong>加粗内容</strong>')
      expect(JSON.stringify(released)).not.toContain('绝密复核备注')
      expect('notes' in released).toBe(false)
    }
    // 内部数据里备注仍然完好，可供审查工作台使用
    const version = store.findVersion({ code: 'C-09' })!
    expect(version.notes).toContain('仅内审可见')
  })

  it('A-01 原审批生效后，即使 B-02 新版已送达，旧申请公开页仍只展示 A-01 正文', () => {
    const { store } = freshStore()
    const decision = store.decideApplication('PUB-A-01', 'approved', { approver: '高审查' })
    expect(decision.ok).toBe(true)

    const view = store.resolvePublicView({ app: 'PUB-A-01' })
    expect(view.kind).toBe('released')
    if (view.kind === 'released') {
      expect(view.versionCode).toBe('A-01')
      expect(view.bodyHtml).toContain('北岭步道主线')
      expect(view.bodyHtml).toContain('<strong>')
      expect(view.bodyHtml).not.toContain('二期竹林段')
      expect(JSON.stringify(view)).not.toContain('复核备注')
      expect(view.approvalNo).toMatch(/^APR-A-01/)
    }

    // 直接按版本访问 B-02：B-02 没有有效公开审批，不释放
    const bView = store.resolvePublicView({ code: 'B-02' })
    expect(bView.kind).toBe('pending')
  })

  it('审批决定改到再次审读时，原申请仍可查询但本次正文暂不释放', () => {
    const { store } = freshStore()
    const result = store.decideApplication('PUB-A-01', 'rereview', { approver: '高审查' })
    expect(result.ok).toBe(true)
    const view = store.resolvePublicView({ app: 'PUB-A-01' })
    expect(view.kind).toBe('pending')
    if (view.kind === 'pending') expect(view.reason).toBe('rereview')

    // 申请记录仍在列表中可查
    expect(store.findApplication('PUB-A-01')?.status).toBe('需再次审读')
    const trace = store.queryOriginalNumber('A-01')
    expect(trace.applications.some((a) => a.applyNo === 'PUB-A-01')).toBe(true)
  })

  it('同一次申请撤回后，即使先前已批准，公开区也停止展示', () => {
    const { store } = freshStore()
    store.decideApplication('PUB-A-01', 'approved')
    expect(store.resolvePublicView({ app: 'PUB-A-01' }).kind).toBe('released')

    const withdrawn = store.withdrawApplication('PUB-A-01', '申请人申请撤回')
    expect(withdrawn.ok).toBe(true)
    const view = store.resolvePublicView({ app: 'PUB-A-01' })
    expect(view.kind).toBe('pending')
    if (view.kind === 'pending') {
      expect(view.reason).toBe('withdrawn')
      expect(view.message).toContain('撤回')
    }
    // 重复撤回幂等
    const again = store.withdrawApplication('PUB-A-01')
    expect(again.duplicated).toBe(true)
  })
})

describe('申请受理与旧申请重开', () => {
  it('同一版本重复提交申请返回原申请，不产生重复受理', () => {
    const { store } = freshStore()
    const first = store.submitPublicApplication({ code: 'A-01' })
    // 播种场景已有 PUB-A-01（待签发且未撤回），所以这里应命中既有申请
    expect(first.data?.applyNo).toBe('PUB-A-01')
    const second = store.submitPublicApplication({ code: 'A-01' })
    expect(second.duplicated).toBe(true)
    expect(store.getState().applications.filter((a) => a.versionCode === 'A-01' && a.status !== '已撤回')).toHaveLength(1)
  })

  it('受理幂等；重复签发不生成第二份审批；重开旧申请不新建申请', () => {
    const { store } = freshStore()
    const accept1 = store.acceptApplication('PUB-A-01')
    expect(accept1.ok).toBe(true)
    const accept2 = store.acceptApplication('PUB-A-01')
    expect(accept2.duplicated).toBe(true)

    const approve1 = store.decideApplication('PUB-A-01', 'approved')
    const approve2 = store.decideApplication('PUB-A-01', 'approved')
    expect(approve2.duplicated).toBe(true)
    expect(store.getState().applications[0].approval?.approvalNo).toBe(approve1.data?.approval?.approvalNo)

    const before = store.getState().applications.length
    const reopen = store.reopenApplication('PUB-A-01')
    expect(reopen.ok).toBe(true)
    expect(reopen.url).toBe('/bulletin.html?app=PUB-A-01')
    expect(store.getState().applications.length).toBe(before)
    expect(store.findApplication('PUB-A-01')?.reopenCount).toBe(1)
  })
})

describe('解密审查回执与按原编号追溯', () => {
  it('A-01 与 B-02 两版回执可分别核对快照目录与实际备注，并分别办结', () => {
    const { store } = freshStore()
    const a = store.getReceipt('SHD-A-01')!
    const b = store.getReceipt('SHD-B-02')!
    expect(a.notes).toContain('A-01')
    expect(b.notes).toContain('B-02')
    expect(a.bodyHtml).not.toContain('二期竹林段')
    expect(b.bodyHtml).toContain('二期竹林段')

    const rA = store.executeReceiptReview('A-01', { conclusion: 'A-01 目录与备注核对无误，同意公开', reviewer: '沈审查' })
    expect(rA.ok).toBe(true)
    expect(rA.data?.status).toBe('已办结')

    const rB = store.executeReceiptReview('SHD-B-02', { conclusion: 'B-02 新版需另行审读，暂不并入 A-01', reviewer: '沈审查' })
    expect(rB.data?.status).toBe('已办结')

    // 重复执行幂等
    expect(store.executeReceiptReview('A-01').duplicated).toBe(true)

    // 按原编号 A-01 仍能查到已办结的审读过程
    const trace = store.queryOriginalNumber('A-01')
    const aReceipt = trace.receipts.find((r) => r.versionCode === 'A-01')!
    expect(aReceipt.status).toBe('已办结')
    expect(aReceipt.conclusion).toContain('A-01')
    expect(aReceipt.process.some((step) => step.action === '执行审查')).toBe(true)
    expect(trace.timeline.length).toBeGreaterThanOrEqual(3)

    const traceB = store.queryOriginalNumber('B-02')
    expect(traceB.receipts[0]?.status).toBe('已办结')
  })

  it('重复送审同一待审查版本不生成第二张回执', () => {
    const { store } = freshStore()
    const result = store.submitVersionForReview({ code: 'A-01' })
    expect(result.duplicated).toBe(true)
    expect(store.getState().receipts.filter((r) => r.versionCode === 'A-01')).toHaveLength(1)
  })
})

describe('持久化与场景重置', () => {
  it('状态写入存储后，新 store 实例可完整读回', () => {
    const storage = new MemoryStorage()
    const first = new BulletinStore(storage)
    first.saveVersion({ code: 'D-01', bodyHtml: '<p>持久化正文 <strong>粗</strong></p>', notes: '持久化备注' })
    first.submitPublicApplication({ code: 'D-01' })

    const second = new BulletinStore(storage)
    expect(second.findVersion({ code: 'D-01' })?.notes).toBe('持久化备注')
    expect(second.resolvePublicView({ code: 'D-01' }).kind).toBe('pending')
  })

  it('resetScenario 恢复 A-01/B-02 标准场景', () => {
    const { store } = freshStore()
    store.withdrawApplication('PUB-A-01')
    store.executeReceiptReview('A-01', { conclusion: '已办' })
    const reset = store.resetScenario()
    expect(reset.applications[0].status).toBe('待签发')
    expect(reset.receipts.every((r) => r.status === '待审查')).toBe(true)
  })
})
