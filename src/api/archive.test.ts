import { afterEach, expect, it, vi } from 'vitest'
import { setCurrentSpace } from './client'
import { jobArchive } from './endpoints'

afterEach(() => {
  setCurrentSpace('')
  vi.unstubAllGlobals()
})

it('下载成品按当前空间鉴权，补图只提交所选位置', async () => {
  setCurrentSpace('space-a')
  const fetch = vi.fn().mockResolvedValue(new Response('zip', { headers: { 'Content-Type': 'application/zip' } }))
  vi.stubGlobal('fetch', fetch)
  const file = new File(['content'], 'image.png')
  await jobArchive('job/a', 'package', { 2: file })
  const [path, init] = fetch.mock.calls[0]
  expect(path).toMatch(/\/production-jobs\/job%2Fa\/package.zip$/)
  expect(init).toMatchObject({ method: 'POST', credentials: 'include', headers: { 'X-Space-Id': 'space-a', 'X-Artifex-Client': 'console' } })
  expect(init.headers['Content-Type']).toBeUndefined()
  expect(Array.from(init.body.keys())).toEqual(['2'])
})

it('下载失败保留后端错误，不把出错页存成压缩包', async () => {
  vi.stubGlobal('fetch', vi.fn()
    .mockResolvedValueOnce(new Response(JSON.stringify({ message: '图片读不到' }), { status: 502 }))
    .mockResolvedValueOnce(new Response('<html>登录</html>')))
  await expect(jobArchive('job', 'images')).rejects.toMatchObject({ status: 502, message: '图片读不到' })
  await expect(jobArchive('job', 'package')).rejects.toMatchObject({ code: 'BAD_RESPONSE' })
})
