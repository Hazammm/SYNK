"use client";

import { useEffect } from "react";
import ErrorScreen, { retryClass } from "@/components/ErrorScreen";

export default function Error({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <ErrorScreen code="Oops" title="Something went wrong" message="Synk hit an unexpected problem loading this page. Try again, and if it keeps happening, come back in a minute.">
      <button type="button" className={retryClass} onClick={() => retry()}>Try again</button>
    </ErrorScreen>
  );
}
