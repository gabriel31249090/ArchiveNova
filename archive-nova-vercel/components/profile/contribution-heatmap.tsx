'use client'

import { useMemo } from 'react'
import { handleHorizontalScroll } from '@/components/ui/horizontal-scroll'

type Day = { date: string; count: number }

export function ContributionHeatmap({ days }: { days: Day[] }) {
  const normalized = useMemo(() => {
    const map = new Map(days.map((item) => [item.date.slice(0, 10), Number(item.count || 0)]))
    const end = new Date()
    end.setHours(0, 0, 0, 0)
    const start = new Date(end)
    start.setDate(start.getDate() - 364)
    const pad = start.getDay()
    const cells: Array<{ date: string; count: number; empty?: boolean }> = Array.from({ length: pad }, () => ({ date: '', count: 0, empty: true }))
    for (let cursor = new Date(start); cursor <= end; cursor.setDate(cursor.getDate() + 1)) {
      const key = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}-${String(cursor.getDate()).padStart(2, '0')}`
      cells.push({ date: key, count: map.get(key) || 0 })
    }
    return cells
  }, [days])

  const activeDays = normalized.filter((item) => !item.empty && item.count > 0).reverse()
  const total = activeDays.reduce((sum, item) => sum + item.count, 0)
  const dateLabel = (date: string) => date.split('-').reverse().join('/')
  const countLabel = (count: number) => `${count} ${count === 1 ? 'contribuição' : 'contribuições'}`
  const level = (count: number) => count <= 0 ? 0 : count <= 1 ? 1 : count <= 3 ? 2 : count <= 6 ? 3 : 4

  return (
    <section className="contribution-heatmap-card">
      <header><div><p className="eyebrow">Contribuições</p><h2>{countLabel(total)} no último ano</h2></div><small>Capítulos publicados, posts e contribuições aceitas.</small></header>
      <div className="contribution-scroll" role="region" aria-label="Calendário anual de contribuições, com rolagem horizontal" tabIndex={0} onKeyDown={handleHorizontalScroll}>
        <div className="contribution-week-labels" aria-hidden="true"><span>Seg</span><span>Qua</span><span>Sex</span></div>
        <div className="contribution-grid" aria-hidden="true">
          {normalized.map((item, index) => item.empty ? <span className="empty" key={`empty-${index}`} /> : <span key={item.date} className={`level-${level(item.count)}`} title={`${dateLabel(item.date)}: ${countLabel(item.count)}`} />)}
        </div>
      </div>
      <footer aria-hidden="true"><span>Menos</span>{[0,1,2,3,4].map((value) => <i key={value} className={`level-${value}`} />)}<span>Mais</span></footer>
      <details className="contribution-date-list">
        <summary>Ver contribuições por data</summary>
        {activeDays.length ? <><p>Datas com atividade. As demais datas não tiveram contribuições.</p><table><caption className="contribution-date-caption">Contribuições por data no último ano</caption><thead><tr><th scope="col">Data</th><th scope="col">Atividade</th></tr></thead><tbody>{activeDays.map((item) => <tr key={item.date}><td><time dateTime={item.date}>{dateLabel(item.date)}</time></td><td>{countLabel(item.count)}</td></tr>)}</tbody></table></> : <p>Nenhuma contribuição neste período.</p>}
      </details>
    </section>
  )
}
