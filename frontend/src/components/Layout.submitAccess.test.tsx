import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import Layout from './Layout'
import Testing from '../pages/Testing'
import { authApi, fournosApi } from '../services/api'
import { clearSession } from '../stores/authStore'

function submitAccessClient() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
  client.setQueryData(['auth-config'], { google_enabled: false, local_login_enabled: true })
  client.setQueryData(['hearthStatus'], { configured: false, available: false })
  client.setQueryData(['clusters', { activeOnly: false }], {
    clusters: [{ id: 'demo-cluster', name: 'demo-cluster' }],
    total: 1,
  })
  client.setQueryData(['forge-projects'], [{ name: 'demo' }])
  client.setQueryData(['github-prs'], [])
  client.setQueryData(['github-releases'], [])
  client.setQueryData(['github-sync-status'], {})
  client.setQueryData(['fournos-work-item-config'], { enabled: false })
  client.setQueryData(['fournos-run-groups', false], [])
  client.setQueryData(['project-ui-schema', 'demo'], {
    found: true,
    ui_schema: { project: 'demo', modes: [{ id: 'single', label: 'Single', kind: 'form', quick_presets: [], pipelines: [], sections: [] }] },
  })
  return client
}

it('lets signed-out users navigate to Submit, sign in, and use the form', async () => {
  clearSession()
  const client = submitAccessClient()
  const listPipelines = vi.spyOn(fournosApi, 'listPipelines').mockResolvedValue(['forge-test-only'])
  vi.spyOn(fournosApi, 'getClusterOverview').mockResolvedValue({
    cluster: 'demo-cluster', locks: [], current_jobs: [], recurring_jobs: [],
  })
  vi.spyOn(fournosApi, 'listSlotHolds').mockResolvedValue([])
  const login = vi.spyOn(authApi, 'login').mockResolvedValue({ username: 'viewer', role: 'user' })

  const view = render(<QueryClientProvider client={client}>
    <MemoryRouter initialEntries={['/testing?tab=submit&submit_type=forge&submit_step=2']}>
      <Routes>
        <Route element={<Layout />}>
          <Route path="/testing" element={<Testing />} />
        </Route>
      </Routes>
    </MemoryRouter>
  </QueryClientProvider>)

  try {
    const toggle = screen.getByRole('button', { name: /Testing/ })
    if (toggle.getAttribute('aria-expanded') === 'false') fireEvent.click(toggle)
    const links = within(toggle.closest('li')!).getAllByRole('link')
    expect(links.map(link => link.textContent)).toEqual([
      'Submit',
      'Active / Historical Jobs',
      'Automated Jobs',
      'Inference Pipelines',
    ])
    expect(links.map(link => link.getAttribute('href'))).toEqual([
      '/testing?tab=submit',
      '/testing?tab=live',
      '/testing?tab=schedules',
      '/testing?tab=cpt',
    ])

    expect(screen.getByRole('heading', { name: 'Log in to submit a job' })).toBeVisible()
    expect(screen.queryByRole('combobox', { name: 'Project' })).toBeNull()
    expect(screen.queryByPlaceholderText('Search or type a cluster name...')).toBeNull()
    expect(listPipelines).not.toHaveBeenCalled()

    const signInPanel = screen.getByRole('heading', { name: 'Log in to submit a job' }).closest('section')!
    fireEvent.click(within(signInPanel).getByRole('button', { name: 'Sign In' }))
    const dialog = await screen.findByRole('dialog', { name: 'Sign In' })
    fireEvent.change(within(dialog).getByLabelText('Username'), { target: { value: 'viewer' } })
    fireEvent.change(within(dialog).getByLabelText('Password'), { target: { value: 'secret' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Sign In' }))

    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Sign In' })).toBeNull())
    expect(login).toHaveBeenCalledWith('viewer', 'secret')
    expect(screen.queryByRole('heading', { name: 'Log in to submit a job' })).toBeNull()

    const project = (await screen.findByRole<HTMLOptionElement>('option', { name: 'demo' })).parentElement!
    fireEvent.change(project, { target: { value: 'demo' } })
    const cluster = screen.getByPlaceholderText('Search or type a cluster name...')
    fireEvent.change(cluster, { target: { value: 'demo-cluster' } })
    const next = screen.getByRole('button', { name: 'Next: Project Details' })
    await waitFor(() => expect(next).toBeEnabled())
    await waitFor(() => expect(listPipelines).toHaveBeenCalled())
  } finally {
    view.unmount()
    clearSession()
    vi.restoreAllMocks()
  }
})
