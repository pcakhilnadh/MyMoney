import { Download } from 'lucide-react'
import { Page } from '@/components/Page'
import { useLiveQuery } from 'dexie-react-hooks'
import { BarChartCard, DonutChartCard } from '@/components/kit'
import { db } from '@/db/db'
import { transactionsRepo } from '@/db/repos'
import { formatMinor } from '@/lib/money'
import { byCategory, currentMonth, monthTotal, monthlySeries, toCsv } from '@/lib/summary'
import { useCurrency } from '@/money/CurrencyContext'

export default function Insights() {
  const { currency } = useCurrency()
  const txs = useLiveQuery(() => transactionsRepo.list(), []) ?? []
  const cats = useLiveQuery(() => db.categories.toArray(), []) ?? []
  const month = currentMonth()
  const breakdown = byCategory(txs, cats, month)

  function exportCsv() {
    const url = URL.createObjectURL(new Blob([toCsv(txs, cats)], { type: 'text/csv' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `expenses-${month}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <Page
      title="Insights"
      subtitle="Where your money goes"
      actions={
        <button type="button" aria-label="Export CSV" onClick={exportCsv} className="page-key">
          <Download size={20} aria-hidden="true" />
        </button>
      }
      summary={
        <>
          <p className="text-[13px] text-muted-foreground">Spent this month</p>
          <p className="money mt-0.5 text-3xl font-bold text-white">
            {formatMinor(monthTotal(txs, month), currency)}
          </p>
        </>
      }
    >
      <BarChartCard
        title="Monthly Spending Trend"
        data={monthlySeries(txs, month).map((p) => ({ ...p, value: p.value / 100 }))}
      />
      {breakdown.length > 0 && (
        <DonutChartCard
          title="Category Breakdown"
          data={breakdown.map((b) => ({ ...b, value: b.value / 100 }))}
        />
      )}
    </Page>
  )
}
