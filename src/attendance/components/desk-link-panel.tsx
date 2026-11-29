"use client";

import { useActionState, useState } from "react";
import type { ActionResult } from "@/auth/action-result";
import { useAfterSave } from "@/components/ui/after-save";
import { Button } from "@/components/ui/button";
import { inputBase } from "@/components/ui/field";

/**
 * Makes a desk display link and shows it once. Only a hash is stored, so it
 * cannot be shown again; open it on the desk device straight away.
 */
export function DeskLinkPanel({
  createDeskDisplay,
}: {
  createDeskDisplay: (form: FormData) => Promise<ActionResult<{ url: string }>>;
}) {
  const afterSave = useAfterSave();
  const [result, create, pending] = useActionState(
    async (_previous: ActionResult<{ url: string }> | null, form: FormData) => {
      const result = await createDeskDisplay(form);
      if (result.ok) afterSave();
      return result;
    },
    null,
  );
  const [copied, setCopied] = useState(false);

  if (result?.ok) {
    const { url } = result.data;
    return (
      <div className="space-y-3 rounded-tile bg-canvas p-4">
        <div>
          <p className="font-medium">Open this link on the desk screen</p>
          <p className="text-sm text-muted">
            It&apos;s shown only once. Copy it now and open it in the browser on
            that screen.
          </p>
        </div>
        <p className="rounded-control bg-white p-3 font-mono text-xs break-all ring-1 ring-line">
          {url}
        </p>
        <Button
          variant="outline-dark"
          className="w-full"
          onClick={async () => {
            await navigator.clipboard.writeText(url);
            setCopied(true);
          }}
        >
          {copied ? "Copied" : "Copy link"}
        </Button>
      </div>
    );
  }

  return (
    <form action={create}>
      <label htmlFor="desk-label" className="block font-medium">
        Add a desk screen
      </label>
      <p className="mt-1 text-sm text-muted">
        A tablet or spare phone at the desk that shows a code members scan.
      </p>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <input
          id="desk-label"
          name="label"
          required
          maxLength={40}
          placeholder="e.g. Front desk tablet"
          className={`${inputBase} sm:flex-1`}
        />
        <Button
          type="submit"
          variant="outline-dark"
          disabled={pending}
          className="shrink-0"
        >
          {pending ? "Making…" : "Make link"}
        </Button>
      </div>
      {result && !result.ok && (
        <p role="alert" className="mt-3 callout text-sm">
          {result.error}
        </p>
      )}
    </form>
  );
}
