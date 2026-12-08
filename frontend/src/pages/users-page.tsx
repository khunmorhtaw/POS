import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { KeyRound, Pencil, Plus, Search, UserCog } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Badge } from '../components/ui/badge'
import { Button } from '../components/ui/button'
import { Card } from '../components/ui/card'
import { Dialog, DialogContent, DialogFooter } from '../components/ui/dialog'
import { Field, Input, Select } from '../components/ui/input'
import { EmptyState, LoadingBlock, PageHeader } from '../components/ui/page'
import { Pagination } from '../components/ui/pagination'
import { Table, TableWrap, TBody, TD, TH, THead, TR } from '../components/ui/table'
import { api, errorMessage, toQuery } from '../lib/api'
import { useAuth } from '../lib/auth'
import { formatDate } from '../lib/format'
import type { Paginated, Role, User } from '../lib/types'
import { useT } from '../lib/i18n'

const roles: Role[] = ['owner', 'manager', 'pharmacist', 'cashier']

export function UsersPage() {
  const t = useT()
  const { user: me } = useAuth()
  const queryClient = useQueryClient()
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<User | null>(null)
  const [resetting, setResetting] = useState<User | null>(null)

  const users = useQuery({
    queryKey: ['users', page, search],
    queryFn: () =>
      api.get<Paginated<User>>(`/users${toQuery({ page, limit: 15, search: search || undefined })}`),
  })

  return (
    <div>
      <PageHeader
        title={t('users.title')}
        description={t('users.description')}
        actions={
          <Button
            onClick={() => {
              setEditing(null)
              setOpen(true)
            }}
          >
            <Plus className="h-4 w-4" /> {t('users.new')}
          </Button>
        }
      />
      <Card>
        <div className="border-b border-slate-100 p-4">
          <div className="relative max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              className="pl-9"
              placeholder={t('users.searchPlaceholder')}
              value={search}
              onChange={(event) => {
                setSearch(event.target.value)
                setPage(1)
              }}
            />
          </div>
        </div>
        {users.isLoading ? (
          <LoadingBlock />
        ) : users.data?.data.length === 0 ? (
          <EmptyState icon={<UserCog className="h-7 w-7" />} title={t('users.none')} />
        ) : (
          <TableWrap>
            <Table>
              <THead>
                <TR>
                  <TH>{t('users.name')}</TH>
                  <TH>{t('users.email')}</TH>
                  <TH>{t('users.role')}</TH>
                  <TH>{t('users.status')}</TH>
                  <TH>{t('users.created')}</TH>
                  <TH className="text-right">{t('users.actions')}</TH>
                </TR>
              </THead>
              <TBody>
                {users.data?.data.map((user) => (
                  <TR key={user.id}>
                    <TD className="font-medium text-slate-900">
                      {user.name}
                      {user.id === me?.id ? <span className="ml-2 text-xs text-slate-400">{t('common.you')}</span> : null}
                    </TD>
                    <TD>{user.email}</TD>
                    <TD>
                      <Badge tone={user.role === 'owner' ? 'violet' : user.role === 'manager' ? 'blue' : 'slate'}>
                        {t('roles.' + user.role)}
                      </Badge>
                    </TD>
                    <TD>
                      <Badge tone={user.isActive ? 'emerald' : 'red'}>
                        {user.isActive ? t('users.active') : t('users.inactive')}
                      </Badge>
                    </TD>
                    <TD>{formatDate(user.createdAt)}</TD>
                    <TD>
                      <div className="flex justify-end gap-1">
                        <Button size="icon" variant="ghost" title={t('users.editUser')} onClick={() => { setEditing(user); setOpen(true) }}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button size="icon" variant="ghost" title={t('users.resetPassword')} onClick={() => setResetting(user)}>
                          <KeyRound className="h-4 w-4" />
                        </Button>
                      </div>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </TableWrap>
        )}
        {users.data?.meta ? (
          <Pagination
            page={users.data.meta.page}
            totalPages={users.data.meta.totalPages}
            total={users.data.meta.total}
            onPage={setPage}
          />
        ) : null}
      </Card>

      <UserDialog
        open={open}
        user={editing}
        isManager={me?.role === 'manager'}
        onOpenChange={setOpen}
        onSaved={() => {
          void queryClient.invalidateQueries({ queryKey: ['users'] })
          setOpen(false)
          setEditing(null)
        }}
      />

      <ResetPasswordDialog
        user={resetting}
        onOpenChange={(value) => !value && setResetting(null)}
        onSaved={() => setResetting(null)}
      />
    </div>
  )
}

function UserDialog({
  open,
  user,
  isManager,
  onOpenChange,
  onSaved,
}: {
  open: boolean
  user: User | null
  isManager: boolean
  onOpenChange: (open: boolean) => void
  onSaved: () => void
}) {
  const t = useT()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [role, setRole] = useState<Role>('cashier')
  const [isActive, setIsActive] = useState(true)

  useEffect(() => {
    if (!open) return
    setName(user?.name ?? '')
    setEmail(user?.email ?? '')
    setPassword('')
    setRole(user?.role ?? 'cashier')
    setIsActive(user?.isActive ?? true)
  }, [open, user])

  const options = isManager ? roles.filter((item) => item !== 'owner') : roles

  const mutation = useMutation({
    mutationFn: () => {
      if (user) {
        return api.patch(`/users/${user.id}`, { name: name.trim(), email: email.trim(), role, isActive })
      }
      return api.post('/users', { name: name.trim(), email: email.trim(), password, role })
    },
    onSuccess: () => {
      toast.success(t('users.saved'))
      onSaved()
    },
    onError: (error) => toast.error(errorMessage(error)),
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={user ? t('users.editTitle') : t('users.newTitle')}>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            mutation.mutate()
          }}
        >
          <Field label={t('users.name')}>
            <Input value={name} onChange={(event) => setName(event.target.value)} required />
          </Field>
          <Field label={t('users.email')}>
            <Input type="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
          </Field>
          {!user ? (
            <Field label={t('users.temporaryPassword')} hint={t('users.passwordHint')}>
              <Input
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                minLength={8}
                required
              />
            </Field>
          ) : null}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('users.role')}>
              <Select value={role} onChange={(event) => setRole(event.target.value as Role)}>
                {options.map((item) => (
                  <option key={item} value={item}>
                    {t('roles.' + item)}
                  </option>
                ))}
              </Select>
            </Field>
            {user ? (
              <Field label={t('users.status')}>
                <Select value={isActive ? 'active' : 'inactive'} onChange={(event) => setIsActive(event.target.value === 'active')}>
                  <option value="active">{t('users.active')}</option>
                  <option value="inactive">{t('users.inactive')}</option>
                </Select>
              </Field>
            ) : null}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? t('common.saving') : t('users.saveUser')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function ResetPasswordDialog({
  user,
  onOpenChange,
  onSaved,
}: {
  user: User | null
  onOpenChange: (open: boolean) => void
  onSaved: () => void
}) {
  const t = useT()
  const [password, setPassword] = useState('')

  useEffect(() => {
    if (user) setPassword('')
  }, [user])

  const mutation = useMutation({
    mutationFn: () => api.patch(`/users/${user?.id}/password`, { password }),
    onSuccess: () => {
      toast.success(t('users.resetSuccess'))
      onSaved()
    },
    onError: (error) => toast.error(errorMessage(error)),
  })

  return (
    <Dialog open={Boolean(user)} onOpenChange={onOpenChange}>
      <DialogContent title={t('users.resetTitle', { name: user?.name ?? '' })}>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            mutation.mutate()
          }}
        >
          <Field label={t('users.newPassword')} hint={t('users.passwordHint')}>
            <Input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              minLength={8}
              required
            />
          </Field>
          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? t('common.resetting') : t('users.reset')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
