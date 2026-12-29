import type { Metadata } from "next";
import { PCMAAdminPage } from "@/sports/pages/pcma-admin-page";

export const metadata: Metadata = {
  title: "PCMA Clearance & Doctor Oversight",
};

export default function Page() {
  return <PCMAAdminPage />;
}
