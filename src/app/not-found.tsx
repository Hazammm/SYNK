import type { Metadata } from "next";
import ErrorScreen from "@/components/ErrorScreen";

export const metadata: Metadata = { title: "Page not found · Synk" };

export default function NotFound() {
  return <ErrorScreen code="404" title="This page doesn't exist" message="The link may be broken, or the page may have moved. Check the address, or head back home." />;
}
