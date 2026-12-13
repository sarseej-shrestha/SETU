// One new isolated exercise. Explicitly pin the public origin and tenant.
import { chromium } from "playwright";
import { demoTarget } from "./demo-target.mjs";
import { corridorWorkflow } from "../../supabase/tests/corridor-workflow.mjs";
const env = process.env,
  origin = demoTarget(env);
const browser = await chromium.launch({ executablePath: env.CHROMIUM_PATH });
try {
  console.log(
    JSON.stringify(
      await corridorWorkflow({
        browser,
        captureAssignment: env.SETU_FIELD_SCREENSHOT
          ? async (page) => {
              await page
                .locator("#incident-field article")
                .first()
                .evaluate((el) => el.scrollIntoView({ block: "start" }));
              await page.screenshot({
                path: env.SETU_FIELD_SCREENSHOT,
                animations: "disabled",
              });
            }
          : undefined,
        origin,
        api: env.VITE_SUPABASE_URL,
        key: env.VITE_SUPABASE_PUBLISHABLE_KEY,
        org: env.SETU_EXERCISE_ORG,
        commander: {
          email: env.SETU_EXERCISE_EMAIL,
          password: env.SETU_EXERCISE_PASSWORD,
        },
        field: {
          email: env.SETU_FIELD_EMAIL,
          password: env.SETU_FIELD_PASSWORD,
        },
      }),
    ),
  );
} finally {
  await browser.close();
}
