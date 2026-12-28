import { expect,test } from "@playwright/test";
const ref="AG-302254dc-dfa5-4256-9e20-1ba26a7f8fab";
test.beforeEach(async({page})=>{
  await page.route("https://challenges.cloudflare.com/turnstile/v0/api.js**",route=>route.fulfill({contentType:"application/javascript",body:`
    let cb;
    window.turnstile={render:(_el,options)=>{cb=options.callback;setTimeout(()=>cb("synthetic-challenge-token"),30);return "widget";},reset:()=>setTimeout(()=>cb("synthetic-challenge-token"),30),remove:()=>{}};
  `}));
});
test("employer consent, retries and confirmed receipt",async({page})=>{
  const keys:string[]=[];
  await page.route("**/api/v1/intake/employer",async route=>{
    const {payload}=route.request().postDataJSON();
    expect(payload.consent).toBe(true);
    expect(payload.marketingConsent).toBe(false);
    expect(payload.policyVersion).toBe("test-v1");
    expect(payload).not.toHaveProperty("teamId");
    keys.push(payload.idempotencyKey);
    await route.fulfill(keys.length===1?{status:503,json:{ok:false,code:"TEMPORARY_FAILURE"}}:{status:201,json:{ok:true,referenceId:ref}});
  });
  await page.goto("/employers/hire");
  await page.getByLabel("Company name").fill("Synthetic Studio");
  await page.getByLabel("Contact name").fill("Synthetic Contact");
  await page.getByLabel("Work email").fill("contact@example.invalid");
  await page.getByLabel("Phone number").fill("+910000000001");
  await page.getByLabel("Hiring location").fill("Pune");
  await page.getByLabel("Discipline").selectOption("bim");
  await page.getByLabel("Role title").fill("BIM specialist");
  await page.getByLabel("Openings").fill("2");
  await page.getByLabel("Hiring timeline").selectOption("flexible");
  await page.getByRole("checkbox",{name:/I agree/}).check();
  await page.getByRole("button",{name:"Submit requirement"}).click();
  await expect(page.locator("form").getByRole("alert")).toContainText("Keep your details unchanged");
  await page.getByRole("button",{name:"Submit requirement"}).click();
  await expect(page.getByTestId("intake-receipt")).toHaveText(ref);
  expect(keys).toHaveLength(2);expect(keys[0]).toBe(keys[1]);
  expect(page.url()).not.toContain("contact");
  expect(await page.evaluate(()=>JSON.stringify(localStorage))).not.toContain("example.invalid");
});
test("candidate registration and manual privacy withdrawal request",async({page})=>{
  await page.route("**/api/v1/intake/professional",async route=>{
    const {payload}=route.request().postDataJSON();
    expect(payload).toMatchObject({consent:true,marketingConsent:true,discipline:"bim",experienceMonths:12});
    await route.fulfill({status:201,json:{ok:true,referenceId:ref}});
  });
  await page.goto("/professionals/join");
  await page.getByLabel("Full name").fill("Synthetic Candidate");
  await page.getByLabel("Email",{exact:true}).fill("candidate@example.invalid");
  await page.getByLabel("Phone number").fill("+910000000001");
  await page.getByLabel("Current city").fill("Pune");
  await page.getByLabel("Primary discipline").selectOption("bim");
  await page.getByLabel("Relevant experience (months)").fill("12");
  await page.getByLabel("Availability").selectOption("available_now");
  await page.getByRole("checkbox",{name:/I agree/}).check();
  await page.getByRole("checkbox",{name:/marketing updates/}).check();
  await page.getByRole("button",{name:"Submit registration"}).click();
  await expect(page.getByTestId("intake-receipt")).toHaveText(ref);
  await page.route("**/api/v1/intake/contact",async route=>{
    const {payload}=route.request().postDataJSON();
    expect(payload).toMatchObject({category:"privacy_withdrawal",relatedRef:ref,privacyPurpose:"recruitment_processing",consent:true});
    await route.fulfill({status:201,json:{ok:true,referenceId:ref}});
  });
  await page.goto("/contact");
  await page.getByLabel("Name",{exact:true}).fill("Synthetic Candidate");
  await page.getByLabel("Email",{exact:true}).fill("candidate@example.invalid");
  await page.getByLabel("Inquiry type").selectOption("privacy_withdrawal");
  await page.getByLabel("Original submission reference").fill(ref);
  await page.getByLabel("Consent to withdraw").selectOption("recruitment_processing");
  await expect(page.getByText("Submitting this request does not automatically withdraw consent.",{exact:false})).toBeVisible();
  await page.getByLabel("Message").fill("Please withdraw my recruitment consent.");
  await page.getByRole("checkbox",{name:/I agree/}).check();
  await page.getByRole("button",{name:"Send inquiry"}).click();
  await expect(page.getByTestId("intake-receipt")).toHaveText(ref);
});
