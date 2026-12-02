import { describe, expect, it } from 'vitest'
import { createWebNative } from './web-native'
import { getNativePlatform } from './native'

describe('platform native port (web adapter)', () => {
  it('resolves web adapter in jsdom environment', () => {
    const platform = getNativePlatform()
    expect(platform.isDesktop).toBe(false)
    expect(platform.resolveMediaUrl('C:\\video.mp4')).toBeNull()
  })

  it('stores and removes session secrets cleanly on web', async () => {
    const web = createWebNative()
    await web.secrets.store('test-profile', 'sk-demo-123')
    expect(await web.secrets.isConfigured('test-profile')).toBe(true)
    await web.secrets.remove('test-profile')
    expect(await web.secrets.isConfigured('test-profile')).toBe(false)
  })
})
