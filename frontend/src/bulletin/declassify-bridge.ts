import { listRows, saveRows } from '@/data/local-store'
import type { EntryRow } from '@/data/types'
import type { BulletinState } from './types'

/**
 * 简报回执 → 共享编目台「解密审查」模块的只读镜像。
 * 简报工作台是该业务的主办理面；这里把每张档案审读回执同步成一条
 * declassify 记录，使编目台左侧「解密审查」工作台也能按原编号（版本号/回执号）
 * 核对两版目录与实际备注。镜像行带 __bulletinMirror 标记，同步时整体重建，
 * 不影响 declassify 模块里的普通登记记录。
 *
 * 注意：镜像中的「附注」只包含内审复核备注，写入的是内部数据键
 * archive-catalog:entries；公开简报页从不读取该键。
 */

const MIRROR_ID_BASE = 9000
const MIRROR_TAG = '__bulletinMirror'

export function syncDeclassifyMirror(state: BulletinState): void {
  const existing = listRows('declassify')
  const kept = existing.filter((row) => row[MIRROR_TAG] !== '1')
  const mirrors: EntryRow[] = state.receipts.map((receipt, index) => {
    const done = receipt.status === '已办结'
    return {
      id: MIRROR_ID_BASE + index + 1,
      status: done ? '已核准' : '待审读',
      pending: !done,
      abnormal: false,
      [MIRROR_TAG]: '1',
      审查编号: receipt.receiptNo,
      原密级: '档案简报内部复核',
      审查结论: receipt.conclusion ?? '待解密审查工作台执行审查',
      登记编号: receipt.receiptNo,
      负责人: receipt.reviewer ?? receipt.submittedBy,
      生效版本: receipt.versionCode,
      附注: `档案简报版本 ${receipt.versionCode} 实际复核备注：${receipt.notes}`,
    }
  })
  saveRows('declassify', [...kept, ...mirrors])
}

/** 移除镜像行（测试 / 重置共用），保留模块普通数据。 */
export function clearDeclassifyMirror(): EntryRow[] {
  const kept = listRows('declassify').filter((row) => row[MIRROR_TAG] !== '1')
  saveRows('declassify', kept)
  return kept
}
