"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Banner, useBusy } from "../../../../components/chrome";
import { api, downloadAuthed, messageOf } from "../../../../lib/api";
import { labelize, when } from "../../../../lib/format";
import { useSession } from "../../../../lib/session";
import { STATUSES, type Application } from "../../../../lib/types";

export default function ApplicationDetailPage() {
  const params = useParams<{ id: string }>();
  const { token } = useSession();
  const [item, setItem] = useState<Application | null>(null);
  const [letter, setLetter] = useState("");
  const [notes, setNotes] = useState("");
  const [followUp, setFollowUp] = useState("");
  const [status, setStatus] = useState("discovered");
  const [mode, setMode] = useState("manual");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const busy = useBusy();

  function load() {
    if (!token) return;
    api<Application>(`/api/v1/applications/${params.id}`, { token }).then((result) => {
      setItem(result.data);
      setNotes(result.data.notes);
      setStatus(result.data.status);
      setMode(result.data.mode);
      setFollowUp(result.data.followUpAt ? result.data.followUpAt.slice(0, 16) : "");
      if (result.data.coverLetterId) {
        api<{ content: string }>(`/api/v1/cover-letters/${result.data.coverLetterId}`, { token }).then((letterResult) => setLetter(letterResult.data.content)).catch(() => setLetter(""));
      }
    }).catch((caught) => setError(messageOf(caught)));
  }
  useEffect(load, [token, params.id]);

  return (
    <section className="page">
      {error ? <Banner tone="bad">{error}</Banner> : null}
      {busy.error ? <Banner tone="bad">{busy.error}</Banner> : null}
      {notice ? <Banner>{notice}</Banner> : null}
      {item ? (
        <>
          <div>
            <p className="kicker">{item.job.company}</p>
            <h1>{item.job.title}</h1>
            <p className="muted">Submission {labelize(item.submissionStatus)}{item.submissionReference ? ` · ${item.submissionReference}` : ""} · updated {when(item.updatedAt)}</p>
          </div>
          <div className="actions">
            <button className="btn" type="button" disabled={busy.pending} onClick={() => busy.run(async () => {
              if (!token) return;
              await api(`/api/v1/applications/${item.id}/prepare`, { method: "POST", token });
              setNotice("Materials were prepared from your verified profile.");
              load();
            })}>Prepare materials</button>
            <button className="btn-ghost" type="button" disabled={busy.pending} onClick={() => busy.run(async () => {
              if (!token) return;
              const result = await api<{ submitted: boolean; message: string }>(`/api/v1/applications/${item.id}/submit`, { method: "POST", token });
              setNotice(result.data.message);
              load();
            })}>Submit if authorized</button>
            {item.applicationUrl ? <a className="btn-ghost" href={item.applicationUrl} target="_blank" rel="noreferrer">Open form</a> : null}
            {item.resumeVersionId && token ? <button className="btn-ghost" type="button" onClick={() => { void downloadAuthed(`/api/v1/resume-versions/${item.resumeVersionId}/download?format=pdf`, token, "hunto-resume.pdf"); }}>Download resume</button> : null}
            <Link href={`/jobs/${item.jobId}`}>Job</Link>
          </div>
          <div className="grid-2">
            <form className="panel stack" onSubmit={(event) => {
              event.preventDefault();
              if (!token) return;
              busy.run(async () => {
                await api(`/api/v1/applications/${item.id}`, {
                  method: "PATCH",
                  token,
                  body: { status, notes, mode, followUpAt: followUp ? new Date(followUp).toISOString() : null },
                });
                setNotice(status === "applied" ? "Marked applied by you. This is not a platform confirmation." : "Tracker updated.");
                load();
              });
            }}>
              <h2>Tracker</h2>
              <label>Status<select value={status} onChange={(event) => setStatus(event.target.value)}>{STATUSES.map((value) => <option key={value} value={value}>{labelize(value)}</option>)}</select></label>
              <label>Mode<select value={mode} onChange={(event) => setMode(event.target.value)}><option value="manual">Manual</option><option value="assisted">Assisted</option><option value="automated">Authorized automation</option></select></label>
              <label>Follow-up<input type="datetime-local" value={followUp} onChange={(event) => setFollowUp(event.target.value)} /></label>
              <label>Notes<textarea value={notes} onChange={(event) => setNotes(event.target.value)} /></label>
              <button className="btn" type="submit" disabled={busy.pending}>Save</button>
            </form>
            <article className="panel">
              <h2>Cover letter</h2>
              <div className="prose">{letter || "Prepare materials to generate a letter from your profile."}</div>
              <h3>Answers</h3>
              {item.answers.length ? item.answers.map((answer) => (
                <p key={answer.questionKey ?? answer.question}><b>{answer.question}</b><br />{answer.answer}</p>
              )) : <p className="muted">No answers yet.</p>}
              <h3>History</h3>
              {item.events.map((event) => <p key={event.id}>{when(event.createdAt)} · {event.message}</p>)}
            </article>
          </div>
        </>
      ) : null}
    </section>
  );
}
