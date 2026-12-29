import { defineConfig,devices } from "@playwright/test";
// Synthetic UI-only fixture. Browser routes intercept both external challenge
// and intake HTTP. Never use live credentials in this configuration.
export default defineConfig({
  testDir:"./tests/e2e-intake",
  use:{baseURL:"http://127.0.0.1:3001",trace:"retain-on-failure",launchOptions:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE}:{}},
  projects:[{name:"desktop",use:{...devices["Desktop Chrome"]}},{name:"mobile",use:{...devices["Pixel 7"]}}],
  webServer:{command:"pnpm start --hostname 127.0.0.1 --port 3001",url:"http://127.0.0.1:3001",reuseExistingServer:false,timeout:120000,env:{
    APPWRITE_ENDPOINT:"https://appwrite.example.invalid/v1",APPWRITE_PROJECT_ID:"test-project",APPWRITE_DATABASE_ID:"test-db",APPWRITE_STAFF_TEAM_ID:"test-team",APPWRITE_RUNTIME_API_KEY:"synthetic-runtime-key",
    APPWRITE_AUTH_ENABLED:"true",APPWRITE_AUTH_API_KEY:"synthetic-auth-key",APPWRITE_LOGIN_RATE_SECRET:"synthetic-login-secret-never-production",APP_BASE_URL:"http://127.0.0.1:3001",AEC_INTAKE_ENABLED:"true",AEC_INTAKE_STAGING_VERIFIED:"true",AEC_CONSENT_APPROVED:"true",AEC_OUTBOX_VERIFIED:"true",AEC_GUEST_EMAIL_VERIFIED:"false",
    AEC_CONSENT_POLICY_VERSION:"test-v1",AEC_CONSENT_POLICY_URL:"https://guild.example.invalid/privacy",AEC_INTAKE_HMAC_SECRET:"synthetic-only-intake-secret-never-production",TURNSTILE_SITE_KEY:"synthetic-site-key",TURNSTILE_SECRET_KEY:"synthetic-secret-key",VERCEL:"0",
  }},
});
