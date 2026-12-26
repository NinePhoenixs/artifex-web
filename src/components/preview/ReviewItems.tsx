/**
 * @name ReviewItems
 * @description 先展示原稿需要修改的地方，再展示已通过的检查
 * @author Codex
 * @date 2026/12/20
 */
import type { ReviewReport } from '@/api/types'

export function ReviewItems({ items }: { items: ReviewReport['items'] }) {
  return (
    <ul className="pv-check">
      {items.map((it, i) => (
        <li key={i} className={it.passed ? '' : 'bad'}>
          {it.text.replace('anchor 和 purpose', '位置和用途')}
          {it.byRule && it.reason && <small>{it.reason}</small>}
          {!it.byRule && !it.passed && (it.reason || it.quote) && <small>{it.reason}{it.quote && ` 原句「${it.quote}」`}</small>}
          {!it.passed && it.fix && <small>怎么改：{it.fix}</small>}
        </li>
      ))}
    </ul>
  )
}

export default function DraftReview({ report }: { report: ReviewReport }) {
  const failed = report.items.filter((it) => !it.passed)
  const passed = report.items.filter((it) => it.passed)
  return (
    <section className="block">
      <div className="label">
        草稿检查
        <span className={`pv-pill${report.passed ? '' : ' bad'}`}>{passed.length} / {report.items.length} 通过</span>
      </div>
      {failed.length ? (
        <>
          <ReviewItems items={failed} />
          {passed.length > 0 && <details className="pv-passed">
            <summary>已通过 {passed.length} 项</summary>
            <ReviewItems items={passed} />
          </details>}
        </>
      ) : <ReviewItems items={passed} />}
    </section>
  )
}
