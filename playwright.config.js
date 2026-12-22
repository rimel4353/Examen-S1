const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  testDir: './tests/e2e',

  reporter: [
    ['list'],
    ['html', { open: 'never' }]
  ],

  fullyParallel: false,
  workers: 1,

  use: {
    baseURL: 'http://localhost:3000',
    browserName: 'chromium',

    screenshot: 'only-on-failure',
    trace: 'on-first-retry',

    // Microsoft Edge localement, Chromium dans GitHub Actions
    channel: process.env.CI ? undefined : 'msedge',
  },

  webServer: {
    command: 'npm start',
    url: 'http://localhost:3000/menu',
    reuseExistingServer: !process.env.CI,
    timeout: 60000,
  },
});