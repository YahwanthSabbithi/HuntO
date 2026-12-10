"use client";

import { useEffect, useState } from "react";
import { Banner, useBusy } from "../../../components/chrome";
import { api } from "../../../lib/api";
import { useSession } from "../../../lib/session";
import type { Job } from "../../../lib/types";

type Answer = { id: string; question: string; answer: string; questionKey: string };
type Letter = { id: string; content: string; origin: string };

export default function AssistantPage() {
  const { token } = useSession();
  const [jobs, setJobs] = useState<Job[]>([]);
  const [jobId, setJobId] = useState("");
  const [letter, setLetter] = useState<Letter | null>(null);
  const [answers, setAnswers] = useState<Answer[]>([]);
  const [notice, setNotice] = useState("");
  const busy = useBusy();

  useEffect(() => {
    if (!token) return;
    api<Job[]>("/api/v1/matches?pageSize=30&minScore=0", { token }).then((result) => {
      setJobs(result.data);
      const first = result.data[0];
      if (first) setJobId(first.id);
    }).catch(() => undefined);
  }, [token]);

  return (
    <section className="page">
      <div>
        <p className="kicker">Assistant</p>
        <h1>Application writing</h1>
        <p className="muted">Letters and answers stay inside your verified profile. If no free model is configured, HuntO uses a factual template.</p>
      </div>
      {busy.error ? <Banner tone="bad">{busy.error}</Banner> : null}
      {notice ? <Banner>{notice}</Banner> : null}
      <label>Job
        <select value={jobId} onChange={(event) => setJobId(event.target.value)}>
          <option value="">Choose a scored job</option>
          {jobs.map((job) => <option key={job.id} value={job.id}>{job.title} · {job.company}</option>)}
        </select>
      </label>
      <div className="actions">
        <button className="btn" type="button" disabled={!jobId || busy.pending} onClick={() => busy.run(async () => {
          if (!token) return;
          const result = await api<Letter>("/api/v1/ai/cover-letter", { method: "POST", token, body: { jobId } });
          setLetter(result.data);
          setNotice(`Cover letter saved. Source: ${result.data.origin}.`);
        })}>Write cover letter</button>
        <button className="btn-ghost" type="button" disabled={!jobId || busy.pending} onClick={() => busy.run(async () => {
          if (!token) return;
          await api("/api/v1/ai/answers", { method: "POST", token, body: { jobId } });
          const result = await api<Answer[]>(`/api/v1/ai/answers?jobId=${jobId}`, { token });
          setAnswers(result.data);
        })}>Draft answers</button>
      </div>
      {letter ? <article className="panel prose">{letter.content}</article> : null}
      {answers.map((answer) => (
        <form key={answer.id} className="panel stack" onSubmit={(event) => {
          event.preventDefault();
          if (!token) return;
          const text = String(new FormData(event.currentTarget).get("answer") ?? "");
          busy.run(async () => {
            await api(`/api/v1/ai/answers/${answer.id}`, { method: "PUT", token, body: { answer: text } });
            setNotice("Answer saved.");
          });
        }}>
          <b>{answer.question}</b>
          <textarea name="answer" defaultValue={answer.answer} />
          <button className="btn-ghost" type="submit">Save answer</button>
        </form>
      ))}
    </section>
  );
}
