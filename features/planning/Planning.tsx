"use client";

import { useEffect, useState } from "react";

import Page from "@/components/Page";
import { Button, ErrorBox, Loading } from "@/components/ui";
import ClarificationForm from "./ClarificationForm";
import FlowChat from "./FlowChat";
import { fetchMessages } from "@/lib/flow";
import { MAX_PHOTOS, photosSent } from "@/lib/intake";
import { describeMessageContent } from "@/lib/messageContent";

/*
  Step 4: the pipeline works the case in the embedded conversation, except
  when it parks on the case clarification, which gets its own photo form.
*/
export default function Planning({
  runId,
  clarification,
  onSubmit,
}: {
  runId: string;
  clarification: boolean;
  onSubmit: (message: string, files: File[]) => Promise<void>;
}) {
  return (
    <Page progress={{ step: 4, clarification }} bleed={!clarification}>
      {clarification ? (
        <Clarification runId={runId} onSubmit={onSubmit} />
      ) : (
        <FlowChat runId={runId} title="Repair planning" />
      )}
    </Page>
  );
}

function Clarification({
  runId,
  onSubmit,
}: {
  runId: string;
  onSubmit: (message: string, files: File[]) => Promise<void>;
}) {
  const [context, setContext] = useState<{ question: string; sent: number } | "failed" | null>(null);
  const [attempt, setAttempt] = useState(0);

  // The question is the pipeline's latest assistant turn; the photos already
  // sent count against the repair's photo budget, and new ones are numbered
  // on from them. Without them the form cannot number its photos, so a
  // failed load offers a retry instead.
  useEffect(() => {
    let cancelled = false;
    fetchMessages(runId)
      .then((messages) => {
        const last = messages.findLast((m) => m.role === "assistant");
        if (!cancelled) {
          setContext({ question: describeMessageContent(last?.content), sent: photosSent(messages) });
        }
      })
      .catch((err) => {
        console.error("Could not load the clarification question:", err);
        if (!cancelled) setContext("failed");
      });
    return () => {
      cancelled = true;
    };
  }, [runId, attempt]);

  if (context === null) return <Loading className="flex-1">Loading the question…</Loading>;
  if (context === "failed") {
    return (
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
        <ErrorBox className="w-full">The question could not be loaded.</ErrorBox>
        <Button
          variant="primary"
          onClick={() => {
            setContext(null);
            setAttempt((n) => n + 1);
          }}
        >
          Try again
        </Button>
      </div>
    );
  }
  return (
    <ClarificationForm
      question={context.question}
      photoLimit={Math.max(0, MAX_PHOTOS - context.sent)}
      photosBefore={context.sent}
      onSubmit={onSubmit}
    />
  );
}
