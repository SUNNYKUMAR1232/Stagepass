const { test, expect } = require('@playwright/test')

test.use({ channel: process.env.BROWSER_CHANNEL || 'chrome' })
let server
test.beforeAll(async () => {
  const { preview } = await import('vite')
  server = await preview({ preview: { port: 5194, strictPort: true } })
})
test.afterAll(async () => {
  await server?.close()
})

for (const [width, height] of [
  [390, 844],
  [768, 1024],
  [1366, 768],
  [320, 480]
]) {
  test('account dialog at ' + width + 'x' + height, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.route('**/api/auth/**', (route) => route.fulfill({ status: 401, json: {} }))
    await page.goto('http://localhost:5194')
    const opener = page.getByRole('button', { name: 'Sign in or register' })
    const dialog = page.getByRole('dialog')
    for (const mode of ['initial', 'alternate']) {
      if (mode === 'alternate') await page.getByRole('button', { name: 'Toggle theme' }).click()
      await opener.click()
      await expect(dialog).toHaveAccessibleName('STAGEPASS Welcome back')
      if (process.env.CAPTURE) {
        await dialog.locator('.auth-sheet').screenshot({ path: test.info().outputPath(mode + '.png') })
      }
      const password = dialog.getByLabel('Password', { exact: true })
      await dialog.getByLabel('Email').fill('test@example.org')
      await password.fill('invalid-test-value')
      await dialog.getByRole('button', { name: 'Show password' }).click()
      await expect(password).toHaveAttribute('type', 'text')
      await dialog.locator('[type=submit]').click()
      await expect(dialog.getByRole('alert')).toContainText('Invalid email or password')
      await dialog.getByRole('button', { name: 'Register' }).click()
      await expect(password).toHaveValue('')
      await expect(password).toHaveAttribute('type', 'password')
      await expect(dialog.getByRole('alert')).toHaveCount(0)
      await expect(dialog.getByLabel('Full name')).toBeVisible()
      await dialog.locator('[type=submit]').scrollIntoViewIfNeeded()
      await expect(dialog.locator('[type=submit]')).toBeInViewport({ ratio: 0.95 })
      expect(
        await dialog.evaluate((el) => el.firstElementChild.scrollWidth <= el.firstElementChild.clientWidth)
      ).toBe(true)
      await page.keyboard.press('Escape')
      await expect(opener).toBeFocused()
    }
  })
}
