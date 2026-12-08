import { useQuery } from '@tanstack/react-query'
import { Eye, History, Search } from 'lucide-react'
import { useState } from 'react'
import { Badge } from '../components/ui/badge'
import { Button } from '../components/ui/button'
import { Card } from '../components/ui/card'
import { Dialog, DialogContent } from '../components/ui/dialog'
import { Input, Select } from '../components/ui/input'
import { EmptyState, LoadingBlock, PageHeader } from '../components/ui/page'
import { Pagination } from '../components/ui/pagination'
import { Table, TableWrap, TBody, TD, TH, THead, TR } from '../components/ui/table'
import { api, toQuery } from '../lib/api'
import { formatDateTime } from '../lib/format'
import type { AuditLog, Paginated } from '../lib/types'
import { useT } from '../lib/i18n'

const tables = [
  'products',
  'categories',
  'brands',
  'stock_movements',
  'batches',
  'sales',
  'payments',
  'purchases',
  'goods_receipts',
  'opening_stock_sessions',
  'customers',
  'suppliers',
  'users',
  'settings',
]

export function AuditLogsPage() {
  const t = useT()
  const [page, setPage] = useState(1)
  const [action, setAction] = useState('')
  const [tableName, setTableName] = useState('')
  const [selected, setSelected] = useState<AuditLog | null>(null)

  const logs = useQuery({
    queryKey: ['audit-logs', page, action, tableName],
    queryFn: () =>
      api.get<Paginated<AuditLog>>(
        `/audit-logs${toQuery({
          page,
          limit: 25,
          action: action || undefined,
          tableName: tableName || undefined,
        })}`,
      ),
  })

  return (
    <div>
      <PageHeader
        title={t('audit.title')}
        description={t('audit.description')}
      />
      <Card>
        <div className="grid gap-3 border-b border-slate-100 p-4 sm:grid-cols-[1fr_220px]">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              className="pl-9"
              placeholder={t('audit.filterPlaceholder')}
              value={action}
              onChange={(event) => {
                setAction(event.target.value)
                setPage(1)
              }}
            />
          </div>
          <Select
            value={tableName}
            onChange={(event) => {
              setTableName(event.target.value)
              setPage(1)
            }}
          >
            <option value="">{t('audit.allTables')}</option>
            {tables.map((table) => (
              <option key={table} value={table}>
                {table}
              </option>
            ))}
          </Select>
        </div>

        {logs.isLoading ? (
          <LoadingBlock />
        ) : logs.data?.data.length === 0 ? (
          <EmptyState icon={<History className="h-7 w-7" />} title={t('audit.none')} />
        ) : (
          <TableWrap>
            <Table>
              <THead>
                <TR>
                  <TH>{t('audit.when')}</TH>
                  <TH>{t('audit.user')}</TH>
                  <TH>{t('audit.action')}</TH>
                  <TH>{t('audit.table')}</TH>
                  <TH>{t('audit.record')}</TH>
                  <TH className="text-right">{t('audit.details')}</TH>
                </TR>
              </THead>
              <TBody>
                {logs.data?.data.map((log) => (
                  <TR key={log.id}>
                    <TD className="whitespace-nowrap text-xs">{formatDateTime(log.createdAt)}</TD>
                    <TD>{log.userName || t('audit.system')}</TD>
                    <TD>
                      <Badge tone={log.action.includes('deleted') || log.action.includes('voided') ? 'red' : 'blue'}>
                        {log.action}
                      </Badge>
                    </TD>
                    <TD>{log.tableName}</TD>
                    <TD className="max-w-40 truncate font-mono text-xs">{log.recordId}</TD>
                    <TD>
                      <div className="flex justify-end">
                        <Button size="icon" variant="ghost" onClick={() => setSelected(log)} title={t('audit.viewChanges')}>
                          <Eye className="h-4 w-4" />
                        </Button>
                      </div>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </TableWrap>
        )}
        {logs.data?.meta ? (
          <Pagination
            page={logs.data.meta.page}
            totalPages={logs.data.meta.totalPages}
            total={logs.data.meta.total}
            onPage={setPage}
          />
        ) : null}
      </Card>

      <Dialog open={Boolean(selected)} onOpenChange={(open) => !open && setSelected(null)}>
        <DialogContent
          title={selected?.action ?? t('audit.recordTitle')}
          description={selected ? `${selected.tableName} · ${selected.recordId}` : undefined}
          className="max-w-3xl"
        >
          {selected ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">{t('audit.oldValues')}</p>
                <pre className="max-h-96 overflow-auto rounded-lg bg-slate-900 p-3 text-xs text-slate-100">
                  {JSON.stringify(selected.oldValues, null, 2) || 'null'}
                </pre>
              </div>
              <div>
                <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">{t('audit.newValues')}</p>
                <pre className="max-h-96 overflow-auto rounded-lg bg-slate-900 p-3 text-xs text-slate-100">
                  {JSON.stringify(selected.newValues, null, 2) || 'null'}
                </pre>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  )
}
