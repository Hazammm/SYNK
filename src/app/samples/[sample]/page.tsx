import { notFound } from "next/navigation";
import { SAMPLES } from "@/features/landing/samples";

export const instant = false;

export function generateStaticParams() {
  return SAMPLES.map(({ id }) => ({ sample: id }));
}

export default async function SampleLanding({ params }: PageProps<"/samples/[sample]">) {
  const { sample } = await params;
  const found = SAMPLES.find(({ id }) => id === sample);
  if (!found) notFound();
  return <found.Landing signInHref={`/samples/${sample}/sign-in`} />;
}
