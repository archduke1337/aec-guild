import {describe,it,expect,vi} from "vitest";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {StaffLifecycleControls} from "@/components/staff-lifecycle";
vi.mock("next/navigation",()=>({useRouter:()=>({refresh:vi.fn()})}));
describe("password-only staff management",()=>{
  it("offers only a different operational role and never an activation code",()=>{
    const html=renderToStaticMarkup(createElement(StaffLifecycleControls,{id:"synthetic",role:"recruiter"}));
    expect(html).toContain('name="action" value="role"');
    expect(html).toContain('value="publisher"');
    expect(html).not.toContain('value="recruiter"');
    expect(html).not.toContain('value="owner"');
    expect(html).not.toMatch(/invitation|one-time|reissue/i);
    expect(html.match(/<input[^>]*name="attested"[^>]*>/)?.[0]).toContain('required=""');
  });
});
