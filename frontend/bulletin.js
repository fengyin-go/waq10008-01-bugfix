/**
 * 档案简报公开渲染边界：
 * - 只放行正文常规格式标签（段落、加粗、斜体、换行、列表、引用、小标题）；
 * - 危险标签整棵子树丢弃（脚本/样式/表单/媒体等），避免其文本被当正文复制；
 * - 显式标记为内部复核备注的节点（data-internal / data-role=review-notes /
 *   带 note、internal、review 语义的 class）整段移除，任何备注都不进入公开区域；
 * - 其余未登记标签按「解包」处理：只保留其子节点文本与已允许的格式。
 * 调用方（编辑台预览、公开简报页）只应把「公开正文 bodyHtml」传给本渲染器；
 * 复核备注在数据层就是独立字段，这里再做一道 DOM 边界兜底。
 */

const ALLOWED_TAGS = new Set([
  'P',
  'STRONG',
  'B',
  'EM',
  'I',
  'BR',
  'UL',
  'OL',
  'LI',
  'BLOCKQUOTE',
  'H3',
  'H4',
])

/** 这些标签及其全部内容都不得出现在公开简报里。 */
const DROP_SUBTREE_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'LINK',
  'META',
  'IFRAME',
  'OBJECT',
  'EMBED',
  'IMG',
  'PICTURE',
  'SVG',
  'CANVAS',
  'VIDEO',
  'AUDIO',
  'FORM',
  'INPUT',
  'BUTTON',
  'TEXTAREA',
  'SELECT',
  'OPTION',
  'TEMPLATE',
  'NOSCRIPT',
  'HEAD',
  'HTML',
  'BODY',
])

const INTERNAL_CLASS_PATTERN = /(review[-_]?notes?|internal[-_]?notes?|bulletin[-_]?notes?|catalog[-_]?notes?|notes?[-_]?internal|复核备注|内审)/i

function isInternalNode(node) {
  if (node.nodeType !== Node.ELEMENT_NODE) return false
  const el = node
  if (el.hasAttribute && (el.hasAttribute('data-internal') || el.getAttribute('data-internal') === '')) {
    return true
  }
  if (el.getAttribute && el.getAttribute('data-role') === 'review-notes') return true
  const className = typeof el.className === 'string' ? el.className : ''
  if (className && INTERNAL_CLASS_PATTERN.test(className)) return true
  // 常见的备注容器语义标签
  if (el.nodeName === 'ASIDE' && INTERNAL_CLASS_PATTERN.test(`${className} ${el.getAttribute('aria-label') ?? ''}`)) {
    return true
  }
  return false
}

function copyContent(node) {
  if (node.nodeType === Node.TEXT_NODE) {
    return document.createTextNode(node.data)
  }
  if (node.nodeType === Node.ELEMENT_NODE) {
    const name = node.nodeName
    if (DROP_SUBTREE_TAGS.has(name) || isInternalNode(node)) {
      return document.createDocumentFragment()
    }
    const result = ALLOWED_TAGS.has(name)
      ? document.createElement(name.toLowerCase())
      : document.createDocumentFragment()
    for (const child of Array.from(node.childNodes)) {
      result.append(copyContent(child))
    }
    return result
  }
  // 根模板的 DocumentFragment 等容器节点：递归解包，不能整段丢弃。
  const fragment = document.createDocumentFragment()
  for (const child of Array.from(node.childNodes)) {
    fragment.append(copyContent(child))
  }
  return fragment
}

/** 把受信边界内的简报 HTML 安全渲染到 article 容器；返回容器本身。 */
export function renderBulletin(article, text) {
  if (!article) return null
  const input = document.createElement('template')
  input.innerHTML = String(text ?? '')
  article.replaceChildren(copyContent(input.content))
  return article
}

/** 仅做净化、返回 DocumentFragment（便于测试与复用）。 */
export function sanitizeBulletinFragment(text) {
  const input = document.createElement('template')
  input.innerHTML = String(text ?? '')
  return copyContent(input.content)
}

export const BULLETIN_ALLOWED_TAGS = ALLOWED_TAGS
