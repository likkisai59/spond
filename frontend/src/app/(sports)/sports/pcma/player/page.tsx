import type { Metadata } from "next";
import { PCMAPlayerPage } from "@/sports/pages/pcma-player-page";

export const metadata: Metadata = {
  title: "My PCMA Clearance",
};

export default function Page() {
  return <PCMAPlayerPage />;
}
