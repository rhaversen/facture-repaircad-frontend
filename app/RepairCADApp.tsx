"use client";

import { useEffect, useState } from "react";

import { AccountContext, type Account } from "@/components/Account";
import { NavigationContext } from "@/components/Navigation";
import Page from "@/components/Page";
import { ErrorBox, Loading } from "@/components/ui";
import DesignStage from "@/features/design/DesignStage";
import Intake from "@/features/intake/Intake";
import Planning from "@/features/planning/Planning";
import RunList from "@/features/runs/RunList";
import { useFlowRun } from "@/hooks/useFlowRun";
import { authUrl, getMe, logout, type FactureUser } from "@/lib/auth";
import { createRun, resolvePipelines, sendMessage, stageOf, type Pipelines } from "@/lib/flow";
import { forgetRun, loadActiveRun, storeActiveRun } from "@/lib/store";

/*
  The app is one open repair run (or none), and everything shown is derived
  from that run's server state: intake until it has a user turn, planning
  until the pipeline hands off, then the designs. The open run id is the only
  navigation state kept across a refresh.

  "new" is the intake for a run that does not exist yet: the run is created
  on submit, so abandoned drafts never leave empty runs behind.
*/
export default function RepairCADApp() {
  const [ready, setReady] = useState(false);
  const [pipelines, setPipelines] = useState<Pipelines | null>(null);
  const [failed, setFailed] = useState("");
  const [open, setOpen] = useState<string | "new" | null>(null);
  const [user, setUser] = useState<FactureUser | null>(null);

  useEffect(() => {
    (async () => {
      // The shared Facture session cookie is the only sign-in.
      const me = await getMe();
      if (me === null) {
        window.location.assign(authUrl());
        return;
      }
      setUser(me);
      setPipelines(await resolvePipelines());
      setOpen(loadActiveRun());
      setReady(true);
    })().catch((err) => {
      console.error("Startup failed:", err);
      setFailed("RepairCAD could not reach the Facture services. Please reload the page.");
    });
  }, []);

  function openRun(runId: string | "new" | null) {
    storeActiveRun(runId === "new" ? null : runId);
    setOpen(runId);
  }

  // The menu bar's account pill, on every screen.
  const account: Account = {
    user,
    onLogout: async () => {
      await logout();
      window.location.assign(authUrl());
    },
  };

  return (
    <AccountContext.Provider value={account}>
      <NavigationContext.Provider value={{ open, openRun }}>{screen()}</NavigationContext.Provider>
    </AccountContext.Provider>
  );

  function screen() {
    if (failed) {
      return (
        <Page narrow>
          <ErrorBox>{failed}</ErrorBox>
        </Page>
      );
    }
    if (!ready || pipelines === null) {
      return (
        <Page narrow>
          <Loading className="flex-1" />
        </Page>
      );
    }

    if (open === null) {
      return <RunList onOpen={openRun} onNew={() => openRun("new")} />;
    }

    if (open === "new") {
      return (
        <Intake
          onSubmit={async (message, files) => {
            const run = await createRun(pipelines.main);
            await sendMessage(run._id, message, files);
            openRun(run._id);
          }}
        />
      );
    }

    return <OpenRun key={open} runId={open} pipelines={pipelines} onAllRuns={() => openRun(null)} />;
  }
}

function OpenRun({
  runId,
  pipelines,
  onAllRuns,
}: {
  runId: string;
  pipelines: Pipelines;
  onAllRuns: () => void;
}) {
  const { run, missing, hasUserTurn, error, refresh } = useFlowRun(runId);

  // A remembered run that was deleted meanwhile: forget it, back to the list.
  useEffect(() => {
    if (!missing) return;
    forgetRun(runId);
    onAllRuns();
  }, [missing, runId, onAllRuns]);

  if (run === null) {
    return (
      <Page narrow>
        {error ? <ErrorBox>{error}</ErrorBox> : <Loading className="flex-1">Loading your repair…</Loading>}
      </Page>
    );
  }

  const turn = async (message: string, files: File[]) => {
    await sendMessage(runId, message, files);
    await refresh();
  };

  const stage = stageOf(run, hasUserTurn, pipelines.clarificationNode);
  if (stage === "intake") return <Intake onSubmit={turn} />;
  if (stage === "designs") return <DesignStage run={run} />;
  return (
    <Planning
      runId={runId}
      clarification={stage === "clarification"}
      onSubmit={turn}
    />
  );
}
