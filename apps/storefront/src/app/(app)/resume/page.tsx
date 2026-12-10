"use client";

import { useEffect, useRef, useState } from "react";
import { Banner, Empty, useBusy } from "../../../components/chrome";
import { api, downloadAuthed, messageOf } from "../../../lib/api";
import { when } from "../../../lib/format";
import { useSession } from "../../../lib/session";
import type { ResumeRecord } from "../../../lib/types";

type Version = { id: string; label: string; jobId: string; createdAt: string };
type VersionDetail = { id: string; label: string; text: string };

export default function ResumePage() {
  const { token } = useSession();
  const [resumes, setResumes] = useState<ResumeRecord[]>([]);
  const [selected, setSelected] = useState<ResumeRecord | null>(null);
  const selectedId = useRef<string | null>(null);
  const [draft, setDraft] = useState("");
  const [versions, setVersions] = useState<Version[]>([]);
  const [preview, setPreview] = useState("");
  const [jobId, setJobId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const busy = useBusy();

  function load() {
    if (!token) return;
    api<ResumeRecord[]>("/api/v1/resumes", { token }).then((result) => {
      setResumes(result.data);
      const next = result.data.find((item) => item.id === selectedId.current) ?? result.data[0] ?? null;
      selectedId.current = next?.id ?? null;
      setSelected(next);
      setDraft(JSON.stringify(next?.parsed ?? {}, null, 2));
    }).catch((caught) => setError(messageOf(caught)));
    api<Version[]>("/api/v1/resume-versions", { token }).then((result) => setVersions(result.data)).catch(() => undefined);
  }
  useEffect(load, [token]);

  return (
    <section className="page">
      <div className="spread">
        <div>
          <p className="kicker">Resume Studio</p>
          <h1>Resumes</h1>
        </div>
        <form onSubmit={(event) => {
          event.preventDefault();
          const file = (event.currentTarget.elements.namedItem("file") as HTMLInputElement).files?.[0];
          if (!file || !token) return;
          const form = new FormData();
          form.set("file", file);
          busy.run(async () => {
            await api("/api/v1/resumes", { method: "POST", token, form });
            setNotice("Resume stored. Review the extracted profile before applying it.");
            load();
          });
        }}>
          <label>Upload PDF, DOCX, or TXT<input name="file" type="file" accept=".pdf,.docx,.txt,application/pdf,text/plain" /></label>
          <button className="btn" type="submit" disabled={busy.pending}>Upload</button>
        </form>
      </div>
      {error ? <Banner tone="bad">{error}</Banner> : null}
      {busy.error ? <Banner tone="bad">{busy.error}</Banner> : null}
      {notice ? <Banner>{notice}</Banner> : null}
      {resumes.length === 0 ? <Empty>Upload a resume to extract experience, skills, education, and projects. Nothing is invented when a section is missing.</Empty> : (
        <div className="grid-2">
          <article className="panel stack">
            <label>Version
              <select value={selected?.id ?? ""} onChange={(event) => {
                const next = resumes.find((item) => item.id === event.target.value) ?? null;
                selectedId.current = next?.id ?? null;
                setSelected(next);
                setDraft(JSON.stringify(next?.parsed ?? {}, null, 2));
              }}>
                {resumes.map((resume) => <option key={resume.id} value={resume.id}>{resume.filename} · {resume.aiStatus}{resume.isPrimary ? " · primary" : ""}</option>)}
              </select>
            </label>
            <p className="muted">Extraction status: {selected?.aiStatus}. Correct anything that looks wrong, then save.</p>
            <textarea value={draft} onChange={(event) => setDraft(event.target.value)} style={{ minHeight: 280 }} />
            <div className="actions">
              <button className="btn" type="button" disabled={busy.pending || !selected} onClick={() => busy.run(async () => {
                if (!token || !selected) return;
                const parsed = JSON.parse(draft) as Record<string, unknown>;
                const saved = await api<ResumeRecord>(`/api/v1/resumes/${selected.id}`, { method: "PUT", token, body: parsed });
                setSelected(saved.data);
                setNotice("Extraction saved.");
                load();
              })}>Save corrections</button>
              <button className="btn-ghost" type="button" disabled={!selected || !token} onClick={() => {
                if (!token || !selected) return;
                busy.run(async () => {
                  await api(`/api/v1/resumes/${selected.id}/apply`, { method: "POST", token });
                  setNotice("Verified profile updated from this resume.");
                });
              }}>Apply to profile</button>
              {selected && token ? <button className="btn-ghost" type="button" onClick={() => { void downloadAuthed(`/api/v1/resumes/${selected.id}/file`, token, selected.filename).catch((caught) => setError(messageOf(caught))); }}>Download original</button> : null}
              {selected ? <button className="btn-danger" type="button" onClick={() => {
                if (!token || !selected) return;
                busy.run(async () => {
                  await api(`/api/v1/resumes/${selected.id}`, { method: "DELETE", token });
                  setSelected(null);
                  load();
                });
              }}>Delete</button> : null}
            </div>
            <h3>Original text</h3>
            <div className="prose muted">{selected?.text || "No text extracted."}</div>
          </article>
          <article className="panel stack">
            <h2>Job-specific version</h2>
            <p className="muted">Tailoring reorders skills and experience you already have. It does not add employers or skills.</p>
            <label>Job id<input value={jobId} onChange={(event) => setJobId(event.target.value)} placeholder="From a job page" /></label>
            <button className="btn" type="button" disabled={!jobId || busy.pending} onClick={() => busy.run(async () => {
              if (!token) return;
              const result = await api<{ id: string; text: string }>("/api/v1/resumes/tailor", { method: "POST", token, body: { jobId } });
              setPreview(result.data.text);
              load();
            })}>Tailor</button>
            {preview ? <div className="prose">{preview}</div> : null}
            <h3>Saved versions</h3>
            {versions.length === 0 ? <p className="muted">No tailored versions yet.</p> : versions.map((version) => (
              <div key={version.id} className="spread">
                <span>{version.label}<br /><span className="muted">{when(version.createdAt)}</span></span>
                <div className="actions">
                  <button className="btn-ghost" type="button" onClick={() => {
                    if (!token) return;
                    api<VersionDetail>(`/api/v1/resume-versions/${version.id}`, { token }).then((result) => setPreview(result.data.text)).catch((caught) => setError(messageOf(caught)));
                  }}>Preview</button>
                  {token ? <button className="btn-ghost" type="button" onClick={() => { void downloadAuthed(`/api/v1/resume-versions/${version.id}/download?format=txt`, token, "hunto-resume.txt"); }}>TXT</button> : null}
                  {token ? <button className="btn-ghost" type="button" onClick={() => { void downloadAuthed(`/api/v1/resume-versions/${version.id}/download?format=pdf`, token, "hunto-resume.pdf"); }}>PDF</button> : null}
                </div>
              </div>
            ))}
          </article>
        </div>
      )}
    </section>
  );
}
