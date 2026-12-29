import { defineConfig,devices } from "@playwright/test";
export default defineConfig({
  testDir:"./tests/e2e-verification",
  use:{baseURL:"http://127.0.0.1:3002",trace:"retain-on-failure",launchOptions:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE}:{}},
  projects:[{name:"desktop",use:{...devices["Desktop Chrome"]}},{name:"mobile",use:{...devices["Pixel 7"]}}],
  webServer:{command:"node tests/fixtures/start-recruitment-test.mjs",url:"http://127.0.0.1:3002",env:{AEC_TEST_VERIFICATION:"true"},reuseExistingServer:false,timeout:120000},
});
