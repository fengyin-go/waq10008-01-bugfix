import type { BulletinState } from './types'

/**
 * 首次打开简报编辑台时播种的标准审读场景：
 * - 简报《北岭步道开放简报》有两个目录版本：原版 A-01、新版 B-02；
 * - 原版 A-01 的公开申请 PUB-A-01 已经发出，审批尚未签发（待签发）；
 * - 新版 B-02 已由另一位编目员送审，两版各有一张档案审读回执，等待解密审查分别办理；
 * - 两版的编目复核备注都只保存在内审数据中，公开视图永不携带。
 */

const T0 = '2026-12-09T08:30:00+08:00'
const T1 = '2026-12-09T09:05:00+08:00'
const T2 = '2026-12-09T09:40:00+08:00'
const T3 = '2026-12-09T10:10:00+08:00'

export const SEED_BULLETIN_ID = 'BLT-001'

export const SEED_A01_BODY = [
  '<p>北岭步道开放目录（原版 A-01）</p>',
  '<p>一、步道主线：<strong>北岭步道主线</strong>自山门至观景台全长 3.2 公里，经复核后正常开放。</p>',
  '<p>二、沿途服务点：<strong>松风亭</strong>与<strong>望岭台</strong>提供饮水与临时休息。</p>',
  '<p>三、注意事项：雨天暂缓开放临水段，请游客按现场指引通行。</p>',
].join('')

export const SEED_A01_NOTES = [
  '【编目复核备注 · A-01 · 仅内审】',
  '主线里程 3.2 公里与 2024 年测线记录一致；松风亭铭牌编号待补刻，对应案卷 AQ-01-07 已标注。',
  '本备注供解密审查工作台核对，不得进入公开简报正文。复核人：周编目。',
].join('\n')

export const SEED_B02_BODY = [
  '<p>北岭步道开放目录（新版 B-02）</p>',
  '<p>一、二期支线：<strong>北岭步道二期竹林段</strong>新增 1.1 公里，随本次新版简报发布。</p>',
  '<p>二、服务调整：<strong>望岭台服务点</strong>扩建完成，新增急救箱与无障碍坡道。</p>',
  '<p>三、版本关系：A-01 中松风亭铭牌信息以本版 B-02 为准，原版申请仍按原审批边界办理。</p>',
].join('')

export const SEED_B02_NOTES = [
  '【编目复核备注 · B-02 · 仅内审】',
  '二期竹林段为新增目录，需与 A-01 主线分别核对、分别出具审读回执；望岭台扩建照片见数字化批次 DIGI-B02。',
  '本备注供解密审查工作台核对，不得进入公开简报正文。复核人：林编目。',
].join('\n')

export function createSeedState(): BulletinState {
  return {
    schema: 1,
    bulletins: [
      { id: SEED_BULLETIN_ID, title: '北岭步道开放简报', createdAt: T0 },
    ],
    versions: [
      {
        id: 'V-001',
        bulletinId: SEED_BULLETIN_ID,
        code: 'A-01',
        kind: '原版',
        title: '北岭步道开放目录（原版）',
        bodyHtml: SEED_A01_BODY,
        notes: SEED_A01_NOTES,
        author: '周编目',
        createdAt: T0,
        savedAt: T1,
        reviewStatus: '待审读',
        receiptNo: 'SHD-A-01',
        submittedAt: T1,
      },
      {
        id: 'V-002',
        bulletinId: SEED_BULLETIN_ID,
        code: 'B-02',
        kind: '新版',
        title: '北岭步道开放目录（新版）',
        bodyHtml: SEED_B02_BODY,
        notes: SEED_B02_NOTES,
        author: '林编目',
        createdAt: T2,
        savedAt: T2,
        reviewStatus: '待审读',
        receiptNo: 'SHD-B-02',
        submittedAt: T2,
      },
    ],
    applications: [
      {
        id: 'APL-001',
        applyNo: 'PUB-A-01',
        bulletinId: SEED_BULLETIN_ID,
        versionId: 'V-001',
        versionCode: 'A-01',
        applicant: '陈经办',
        createdAt: T3,
        status: '待签发',
        acceptedAt: T3,
        approval: null,
        reopenCount: 0,
        visitCount: 0,
      },
    ],
    receipts: [
      {
        id: 'RCP-001',
        receiptNo: 'SHD-A-01',
        bulletinId: SEED_BULLETIN_ID,
        versionId: 'V-001',
        versionCode: 'A-01',
        bodyHtml: SEED_A01_BODY,
        notes: SEED_A01_NOTES,
        submittedBy: '周编目',
        createdAt: T1,
        status: '待审查',
        process: [
          { at: T1, action: '目录保存', actor: '周编目', detail: '保存 A-01 正文与编目复核备注' },
          { at: T1, action: '送交审读', actor: '周编目', detail: '生成档案审读回执 SHD-A-01' },
        ],
      },
      {
        id: 'RCP-002',
        receiptNo: 'SHD-B-02',
        bulletinId: SEED_BULLETIN_ID,
        versionId: 'V-002',
        versionCode: 'B-02',
        bodyHtml: SEED_B02_BODY,
        notes: SEED_B02_NOTES,
        submittedBy: '林编目',
        createdAt: T2,
        status: '待审查',
        process: [
          { at: T2, action: '目录保存', actor: '林编目', detail: '保存 B-02 新版正文与编目复核备注' },
          { at: T2, action: '送交审读', actor: '林编目', detail: '新版送达，生成档案审读回执 SHD-B-02' },
        ],
      },
    ],
    events: [
      { id: 'EVT-001', at: T0, kind: 'save', message: '建档简报《北岭步道开放简报》', ref: SEED_BULLETIN_ID },
      { id: 'EVT-002', at: T1, kind: 'submit-review', message: '原版 A-01 送交解密审查，回执 SHD-A-01', ref: 'SHD-A-01' },
      { id: 'EVT-003', at: T2, kind: 'submit-review', message: '新版 B-02 送达并送交解密审查，回执 SHD-B-02', ref: 'SHD-B-02' },
      { id: 'EVT-004', at: T3, kind: 'application', message: '经办员陈经办提交原版 A-01 公开申请 PUB-A-01（已发出，审批待签发）', ref: 'PUB-A-01' },
    ],
    seq: { bulletin: 1, version: 2, application: 1, approval: 0, receipt: 2, event: 4 },
  }
}

/** 极简初始正文（与历史 desk.js 的默认草稿保持一致），用于无场景数据时的编辑台。 */
export const DEFAULT_DRAFT_BODY = '<p>北岭步道开放</p>'
