import type { Metadata } from "next";
import { PCMADoctorPage } from "@/sports/pages/pcma-doctor-page";

export const metadata: Metadata = {
  title: "Doctor PCMA Portal",
};

export default function Page() {
  return <PCMADoctorPage />;
}
