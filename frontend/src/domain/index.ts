import * as fonds from './fonds'
import * as series from './series'
import * as fileinv from './fileinv'
import * as item from './item'
import * as conservation from './conservation'
import * as digitize from './digitize'
import * as findingaid from './findingaid'
import * as authority from './authority'
import * as accession from './accession'
import * as declassify from './declassify'
import * as retention from './retention'
import * as transfer from './transfer'
import * as readingroom from './readingroom'
import * as reproduction from './reproduction'
import * as condition from './condition'
import * as storage from './storage'
import * as disaster from './disaster'
import * as statistics from './statistics'

const DOMAINS = {
  fonds,
  series,
  fileinv,
  item,
  conservation,
  digitize,
  findingaid,
  authority,
  accession,
  declassify,
  retention,
  transfer,
  readingroom,
  reproduction,
  condition,
  storage,
  disaster,
  statistics,
}

export function domainFor(key: string) {
  const domain = DOMAINS[key as keyof typeof DOMAINS]
  if (!domain) throw new Error(`没有登记名为 ${key} 的本地领域模块`)
  return domain
}
