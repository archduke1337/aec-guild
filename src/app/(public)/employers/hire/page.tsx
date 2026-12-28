import { IntakePage } from "@/components/intake-page";
export const metadata = { title: "Hire talent" };
export const dynamic="force-dynamic";
export default function Page() { return <IntakePage kind="employer" />; }
