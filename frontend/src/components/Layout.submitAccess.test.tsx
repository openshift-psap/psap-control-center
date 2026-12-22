import { fireEvent, render, screen, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import Layout from './Layout'
import Testing from '../pages/Testing'
import { clearSession } from '../stores/authStore'

it('lets signed-out users reach Submit and open the existing sign-in dialog', async () => {
  clearSession()
  vi.stubEnv('VITE_PERFORMANCE_DASHBOARD_PRODUCTION_URL', 'https://inference.example.test')
  vi.stubEnv('VITE_PERFORMANCE_DASHBOARD_STAGING_URL', 'https://staging.example.test')
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
  client.setQueryData(['auth-config'], { google_enabled: true, local_login_enabled: false })
  client.setQueryData(['hearthStatus'], { configured: false, available: false })
  client.setQueryData(['clusters', { activeOnly: false }], { clusters: [], total: 0 })
  client.setQueryData(['forge-projects'], [])
  client.setQueryData(['fournos-pipelines'], [])
  client.setQueryData(['github-prs'], [])
  client.setQueryData(['github-sync-status'], {})
  client.setQueryData(['fournos-work-item-config'], { enabled: false })
  client.setQueryData(['fournos-run-groups', false], [])

  const view = render(<QueryClientProvider client={client}>
    <MemoryRouter initialEntries={['/testing?tab=live']}>
      <Routes>
        <Route element={<Layout />}>
          <Route path="/testing" element={<Testing />} />
        </Route>
      </Routes>
    </MemoryRouter>
  </QueryClientProvider>)

  try {
    fireEvent.click(screen.getByRole('link', { name: 'Submit' }))
    const overlay = screen.getByRole('dialog', { name: 'Log in to submit a job' })
    expect(overlay).toBeVisible()
    fireEvent.click(within(overlay).getByRole('button', { name: 'Sign In' }))
    expect(await screen.findByRole('dialog', { name: 'Sign In' })).toBeVisible()
  } finally {
    view.unmount()
    vi.unstubAllEnvs()
  }
})
