import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { clusterApi, fournosApi, hearthApi } from '../services/api'
import { clearSession, setSession } from '../stores/authStore'
import Testing from './Testing'

function CurrentAddress() {
  const { pathname, search } = useLocation()
  return <output aria-label="Current address">{pathname}{search}</output>
}

function renderJobs(address: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={client}>
    <MemoryRouter initialEntries={[address]}>
      <CurrentAddress />
      <Testing />
    </MemoryRouter>
  </QueryClientProvider>)
}

const userFilter = () => screen.getByRole('combobox', { name: 'Filter by user' })
const selectTab = (name: string) => fireEvent.click(screen.getByRole('tab', { name }))
const currentAddress = () => screen.getByLabelText('Current address').textContent!

beforeEach(() => {
  vi.spyOn(clusterApi, 'list').mockResolvedValue({ clusters: [], total: 0 })
  vi.spyOn(hearthApi, 'listClusters').mockResolvedValue({ clusters: [], total: 0, available: false })
  vi.spyOn(fournosApi, 'listProjects').mockResolvedValue([])
  vi.spyOn(fournosApi, 'getLiveJobSummary').mockResolvedValue({ total: 0, by_status: {}, by_cluster: {} })
  vi.spyOn(fournosApi, 'getHistoryFilterOptions').mockResolvedValue({
    identities: [], repositories: [], pr_numbers: [], source_shas: [], forge: [], tags: [],
    work_item_providers: [], work_item_keys: [],
  })
  vi.spyOn(fournosApi, 'getHistoryPreference').mockResolvedValue({
    state: {
      query: '', project: '', cluster: '', status: '', requester_scope: 'all', identity: 'Saved user',
      failure_outcome: '', repository: '', pr_number: null, source_sha: '', forge: '',
      work_item_provider: '', work_item_key: '', tags: [], history_date: '', from_time: '00:00',
      to_time: '23:59', sort_by: 'date', sort_dir: 'desc', per_page: 100,
    },
    schema_version: 1,
    updated_at: null,
  })
  vi.spyOn(fournosApi, 'saveHistoryPreference').mockImplementation(async state => ({
    state, schema_version: 1, updated_at: null,
  }))
  vi.spyOn(fournosApi, 'listJobs').mockResolvedValue({ jobs: [], total: 0, page: 1, per_page: 50 })
})

afterEach(() => {
  clearSession()
  vi.restoreAllMocks()
})

it('keeps a Live user edit when switching back to History before the search debounce', async () => {
  setSession({ username: 'viewer', role: 'user' })
  renderJobs('/testing?tab=history&identity=Alice&repository=example%2Frepo')
  expect(userFilter()).toHaveValue('Alice')

  selectTab('Live')
  fireEvent.change(userFilter(), { target: { value: 'Bob Smith' } })
  selectTab('History')

  expect(userFilter()).toHaveValue('Bob Smith')
  await waitFor(() => expect(fournosApi.listJobs).toHaveBeenLastCalledWith(expect.objectContaining({
    tab: 'history', identity: 'Bob Smith', repository: 'example/repo',
  })))
})

it('sends the Live user filter, restores it after reload, and keeps it cleared on both tabs', async () => {
  setSession({ username: 'viewer', role: 'user' })
  const { unmount } = renderJobs('/testing?tab=live&page=2')
  fireEvent.change(userFilter(), { target: { value: '  Bob Smith  ' } })
  await waitFor(() => expect(fournosApi.listJobs).toHaveBeenLastCalledWith(expect.objectContaining({
    tab: 'live', identity: 'Bob Smith', page: 1,
  })))

  const address = currentAddress()
  unmount()
  vi.mocked(fournosApi.listJobs).mockClear()
  renderJobs(address)
  expect((userFilter() as HTMLInputElement).value.trim()).toBe('Bob Smith')
  await waitFor(() => expect(fournosApi.listJobs).toHaveBeenLastCalledWith(expect.objectContaining({
    tab: 'live', identity: 'Bob Smith', page: 1,
  })))

  fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
  expect(userFilter()).toHaveValue('')
  await waitFor(() => expect(fournosApi.listJobs).toHaveBeenLastCalledWith(expect.objectContaining({
    tab: 'live', identity: undefined,
  })))
  selectTab('History')
  expect(userFilter()).toHaveValue('')
  await waitFor(() => expect(fournosApi.listJobs).toHaveBeenLastCalledWith(expect.objectContaining({
    tab: 'history', identity: undefined,
  })))
  expect(fournosApi.getHistoryPreference).not.toHaveBeenCalled()
  selectTab('Live')
  expect(userFilter()).toHaveValue('')
})

it('hides and ignores a Live user filter when signed out', async () => {
  clearSession()
  renderJobs('/testing?tab=live&identity=Bob')

  expect(screen.queryByRole('combobox', { name: 'Filter by user' })).not.toBeInTheDocument()
  await waitFor(() => expect(fournosApi.listJobs).toHaveBeenLastCalledWith(expect.objectContaining({
    tab: 'live', identity: undefined,
  })))
  expect(fournosApi.getHistoryFilterOptions).not.toHaveBeenCalled()
})
