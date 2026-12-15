import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Icon } from "../components/Icon";
import {
  ConfirmDialog,
  DetailRow,
  EmptyState,
  ErrorState,
  Field,
  LoadingList,
  Modal,
  PageHeader,
  Spinner,
  StatCard,
  Tabs,
} from "../components/ui";
import { useToast } from "../context/ToastContext";
import { api, buildQuery } from "../lib/api";
import type { CareerSummary, Interview, Job, Offer, ResumeVersion } from "../lib/types";
import { useApi } from "../lib/useApi";
import { cn, formatDate, formatShortDate, formatTime12, statusClass, todayISO } from "../lib/utils";

const JOB_STATUSES = ["Interested", "Saved", "Preparing Application", "Applied", "Assessment", "Interview Scheduled", "Interviewing", "Offer Received", "Rejected", "Withdrawn"];
const INTERVIEW_ROUNDS = ["HR Screening", "Communication Round", "Technical Assessment", "Technical Interview", "Managerial Round", "Final HR Round", "Offer Discussion"];
const INTERVIEW_STATUSES = ["scheduled", "completed", "passed", "failed", "cancelled"];
const INTERVIEW_RESULTS = ["", "Pending", "Selected", "Rejected", "On Hold", "Next Round"];

function JobForm({ job, onClose, onSaved }: { job: Job | "new"; onClose: () => void; onSaved: () => void }) {
  const isNew = job === "new";
  const toast = useToast();
  const [company, setCompany] = useState(isNew ? "" : job.company);
  const [title, setTitle] = useState(isNew ? "" : job.job_title);
  const [status, setStatus] = useState(isNew ? "Applied" : job.status);
  const [location, setLocation] = useState(isNew ? "" : job.location);
  const [workMode, setWorkMode] = useState(isNew ? "" : job.work_mode);
  const [salary, setSalary] = useState(isNew ? "" : job.salary_range);
  const [applicationDate, setApplicationDate] = useState(isNew ? todayISO() : job.application_date || "");
  const [followUp, setFollowUp] = useState(isNew ? "" : job.follow_up_date || "");
  const [url, setUrl] = useState(isNew ? "" : job.job_url);
  const [skills, setSkills] = useState(isNew ? "" : job.required_skills);
  const [resume, setResume] = useState(isNew ? "" : job.resume_version);
  const [recruiter, setRecruiter] = useState(isNew ? "" : job.recruiter_name);
  const [contact, setContact] = useState(isNew ? "" : job.recruiter_contact);
  const [description, setDescription] = useState(isNew ? "" : job.job_description);
  const [coverLetter, setCoverLetter] = useState(isNew ? "" : job.cover_letter);
  const [notes, setNotes] = useState(isNew ? "" : job.notes);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    const payload = {
      company: company.trim(),
      job_title: title.trim(),
      status,
      location,
      work_mode: workMode,
      salary_range: salary,
      application_date: applicationDate || null,
      follow_up_date: followUp || null,
      job_url: url,
      required_skills: skills,
      resume_version: resume,
      recruiter_name: recruiter,
      recruiter_contact: contact,
      job_description: description,
      cover_letter: coverLetter,
      notes,
    };
    try {
      if (isNew) await api.post("/career/jobs", payload);
      else await api.patch(`/career/jobs/${job.id}`, payload);
      toast.success(isNew ? "Application added" : "Application updated");
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save application");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open onClose={onClose} wide
      title={isNew ? "New job application" : "Edit application"}
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" form="job-form" className="btn-primary" disabled={busy}>{busy && <Spinner size={15} />} {isNew ? "Add application" : "Save"}</button>
        </>
      }
    >
      <form id="job-form" onSubmit={submit} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Company">
            <input className="input" value={company} onChange={(event) => setCompany(event.target.value)} required autoFocus />
          </Field>
          <Field label="Job title">
            <input className="input" value={title} onChange={(event) => setTitle(event.target.value)} required />
          </Field>
          <Field label="Status">
            <select className="input" value={status} onChange={(event) => setStatus(event.target.value)}>
              {JOB_STATUSES.map((item) => <option key={item}>{item}</option>)}
            </select>
          </Field>
          <Field label="Location">
            <input className="input" value={location} onChange={(event) => setLocation(event.target.value)} placeholder="Remote / Bengaluru" />
          </Field>
          <Field label="Work mode">
            <input className="input" value={workMode} onChange={(event) => setWorkMode(event.target.value)} placeholder="Remote, Hybrid, Onsite" />
          </Field>
          <Field label="Salary range">
            <input className="input" value={salary} onChange={(event) => setSalary(event.target.value)} />
          </Field>
          <Field label="Application date">
            <input type="date" className="input" value={applicationDate} onChange={(event) => setApplicationDate(event.target.value)} />
          </Field>
          <Field label="Follow-up date">
            <input type="date" className="input" value={followUp} onChange={(event) => setFollowUp(event.target.value)} />
          </Field>
          <Field label="Job URL" className="sm:col-span-2">
            <input className="input" value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://..." />
          </Field>
          <Field label="Required skills" className="sm:col-span-2">
            <input className="input" value={skills} onChange={(event) => setSkills(event.target.value)} placeholder="React, TypeScript, SQL" />
          </Field>
          <Field label="Resume version">
            <input className="input" value={resume} onChange={(event) => setResume(event.target.value)} placeholder="v3 — frontend" />
          </Field>
          <Field label="Recruiter name">
            <input className="input" value={recruiter} onChange={(event) => setRecruiter(event.target.value)} />
          </Field>
          <Field label="Recruiter contact">
            <input className="input" value={contact} onChange={(event) => setContact(event.target.value)} />
          </Field>
        </div>
        <Field label="Job description">
          <textarea className="input min-h-[70px]" value={description} onChange={(event) => setDescription(event.target.value)} />
        </Field>
        <Field label="Cover letter">
          <textarea className="input min-h-[70px]" value={coverLetter} onChange={(event) => setCoverLetter(event.target.value)} />
        </Field>
        <Field label="Notes">
          <textarea className="input min-h-[60px]" value={notes} onChange={(event) => setNotes(event.target.value)} />
        </Field>
        {error && <p className="text-xs font-medium text-rose-500">{error}</p>}
      </form>
    </Modal>
  );
}

function InterviewForm({
  interview,
  jobs,
  onClose,
  onSaved,
}: {
  interview: Interview | "new";
  jobs: Job[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const isNew = interview === "new";
  const toast = useToast();
  const [jobId, setJobId] = useState(isNew ? "" : interview.job_application_id ? String(interview.job_application_id) : "");
  const [company, setCompany] = useState(isNew ? "" : interview.company);
  const [role, setRole] = useState(isNew ? "" : interview.role);
  const [round, setRound] = useState(isNew ? "Technical Interview" : interview.round);
  const [date, setDate] = useState(isNew ? todayISO() : interview.interview_date);
  const [time, setTime] = useState(isNew ? "10:00" : interview.interview_time);
  const [mode, setMode] = useState(isNew ? "Online" : interview.mode);
  const [link, setLink] = useState(isNew ? "" : interview.meeting_link);
  const [interviewer, setInterviewer] = useState(isNew ? "" : interview.interviewer_name);
  const [contact, setContact] = useState(isNew ? "" : interview.contact_details);
  const [prepNotes, setPrepNotes] = useState(isNew ? "" : interview.preparation_notes);
  const [expected, setExpected] = useState(isNew ? "" : interview.expected_questions);
  const [actual, setActual] = useState(isNew ? "" : interview.actual_questions);
  const [feedback, setFeedback] = useState(isNew ? "" : interview.feedback);
  const [result, setResult] = useState(isNew ? "" : interview.result);
  const [nextDate, setNextDate] = useState(isNew ? "" : interview.next_round_date || "");
  const [status, setStatus] = useState(isNew ? "scheduled" : interview.status);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    const payload = {
      job_application_id: jobId ? Number(jobId) : null,
      company: company.trim(),
      role,
      round,
      interview_date: date,
      interview_time: time,
      mode,
      meeting_link: link,
      interviewer_name: interviewer,
      contact_details: contact,
      preparation_notes: prepNotes,
      expected_questions: expected,
      actual_questions: actual,
      feedback,
      result,
      next_round_date: nextDate || null,
      status,
    };
    try {
      if (isNew) await api.post("/career/interviews", payload);
      else await api.patch(`/career/interviews/${interview.id}`, payload);
      toast.success(isNew ? "Interview scheduled" : "Interview updated");
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save interview");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open onClose={onClose} wide
      title={isNew ? "Schedule interview" : "Edit interview"}
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" form="interview-form" className="btn-primary" disabled={busy}>{busy && <Spinner size={15} />} {isNew ? "Schedule" : "Save"}</button>
        </>
      }
    >
      <form id="interview-form" onSubmit={submit} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Linked application">
            <select
              className="input"
              value={jobId}
              onChange={(event) => {
                setJobId(event.target.value);
                const selected = jobs.find((job) => String(job.id) === event.target.value);
                if (selected) {
                  setCompany(selected.company);
                  setRole(selected.job_title);
                }
              }}
            >
              <option value="">None</option>
              {jobs.map((job) => <option key={job.id} value={job.id}>{job.company} — {job.job_title}</option>)}
            </select>
          </Field>
          <Field label="Company">
            <input className="input" value={company} onChange={(event) => setCompany(event.target.value)} required />
          </Field>
          <Field label="Role">
            <input className="input" value={role} onChange={(event) => setRole(event.target.value)} />
          </Field>
          <Field label="Round">
            <select className="input" value={round} onChange={(event) => setRound(event.target.value)}>
              {INTERVIEW_ROUNDS.map((item) => <option key={item}>{item}</option>)}
            </select>
          </Field>
          <Field label="Date">
            <input type="date" className="input" value={date} onChange={(event) => setDate(event.target.value)} required />
          </Field>
          <Field label="Time">
            <input type="time" className="input" value={time} onChange={(event) => setTime(event.target.value)} />
          </Field>
          <Field label="Mode">
            <select className="input" value={mode} onChange={(event) => setMode(event.target.value)}>
              {["Online", "Phone", "In person"].map((item) => <option key={item}>{item}</option>)}
            </select>
          </Field>
          <Field label="Status">
            <select className="input" value={status} onChange={(event) => setStatus(event.target.value)}>
              {INTERVIEW_STATUSES.map((item) => <option key={item}>{item}</option>)}
            </select>
          </Field>
          <Field label="Meeting link" className="sm:col-span-2">
            <input className="input" value={link} onChange={(event) => setLink(event.target.value)} placeholder="https://meet..." />
          </Field>
          <Field label="Interviewer">
            <input className="input" value={interviewer} onChange={(event) => setInterviewer(event.target.value)} />
          </Field>
          <Field label="Contact details">
            <input className="input" value={contact} onChange={(event) => setContact(event.target.value)} />
          </Field>
          <Field label="Result">
            <select className="input" value={result} onChange={(event) => setResult(event.target.value)}>
              {INTERVIEW_RESULTS.map((item) => <option key={item} value={item}>{item || "Not decided"}</option>)}
            </select>
          </Field>
          <Field label="Next round date">
            <input type="date" className="input" value={nextDate} onChange={(event) => setNextDate(event.target.value)} />
          </Field>
        </div>
        <Field label="Preparation notes">
          <textarea className="input min-h-[60px]" value={prepNotes} onChange={(event) => setPrepNotes(event.target.value)} />
        </Field>
        <Field label="Expected questions">
          <textarea className="input min-h-[60px]" value={expected} onChange={(event) => setExpected(event.target.value)} />
        </Field>
        <Field label="Actual questions asked">
          <textarea className="input min-h-[60px]" value={actual} onChange={(event) => setActual(event.target.value)} />
        </Field>
        <Field label="Feedback">
          <textarea className="input min-h-[60px]" value={feedback} onChange={(event) => setFeedback(event.target.value)} />
        </Field>
        {error && <p className="text-xs font-medium text-rose-500">{error}</p>}
      </form>
    </Modal>
  );
}

function ResumesOffersSection() {
  const toast = useToast();
  const resumesState = useApi<{ items: ResumeVersion[] }>("/career/resumes");
  const offersState = useApi<{ items: Offer[] }>("/career/offers");
  const [resumeName, setResumeName] = useState("");
  const [resumeLink, setResumeLink] = useState("");
  const [resumeDefault, setResumeDefault] = useState(false);
  const [company, setCompany] = useState("");
  const [role, setRole] = useState("");
  const [ctc, setCtc] = useState("");
  const [offerStatus, setOfferStatus] = useState<Offer["status"]>("Pending");

  const addResume = async () => {
    if (!resumeName.trim()) return;
    try {
      await api.post("/career/resumes", {
        name: resumeName.trim(),
        link: resumeLink.trim(),
        is_default: resumeDefault,
      });
      setResumeName("");
      setResumeLink("");
      setResumeDefault(false);
      resumesState.reload();
      toast.success("Resume saved");
    } catch {
      toast.error("Could not save resume");
    }
  };

  const addOffer = async () => {
    if (!company.trim()) return;
    try {
      await api.post("/career/offers", {
        company: company.trim(),
        role: role.trim(),
        ctc: ctc.trim(),
        status: offerStatus,
        offer_date: todayISO(),
      });
      setCompany("");
      setRole("");
      setCtc("");
      offersState.reload();
      toast.success("Offer tracked");
    } catch {
      toast.error("Could not add offer");
    }
  };

  const patchOffer = async (offer: Offer, patch: Record<string, unknown>) => {
    try {
      await api.patch(`/career/offers/${offer.id}`, patch);
      offersState.reload();
    } catch {
      toast.error("Could not update offer");
    }
  };

  const resumes = resumesState.data?.items ?? [];
  const offers = offersState.data?.items ?? [];

  return (
    <div className="mb-4 grid gap-4 lg:grid-cols-2">
      <section className="card p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <p className="section-title">Resume versions</p>
          <span className="muted text-[11px]">Default is used first</span>
        </div>
        {resumes.length ? (
          <ul className="mb-3 space-y-2">
            {resumes.map((resume) => (
              <li key={resume.id} className="flex items-center gap-2 rounded-xl border border-[var(--border)] px-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">
                    {resume.name}
                    {resume.is_default && <span className="chip ml-2 px-1.5 py-0 text-[10px]">Default</span>}
                  </p>
                  {resume.link && (
                    <a href={resume.link} target="_blank" rel="noreferrer" className="muted truncate text-[11px] hover:text-[var(--primary)]">
                      {resume.link}
                    </a>
                  )}
                </div>
                {!resume.is_default && (
                  <button
                    type="button"
                    className="chip"
                    onClick={() => void api.patch(`/career/resumes/${resume.id}`, { is_default: true }).then(() => resumesState.reload())}
                  >
                    Set default
                  </button>
                )}
                <button
                  type="button"
                  className="icon-btn h-7 w-7 hover:text-rose-500"
                  aria-label={`Delete ${resume.name}`}
                  onClick={() => void api.delete(`/career/resumes/${resume.id}`).then(() => resumesState.reload())}
                >
                  <Icon name="trash" size={13} />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted mb-3 text-sm">No resumes yet. Add each version you send out.</p>
        )}
        <div className="flex flex-wrap gap-2">
          <input className="input min-w-[130px] flex-1" value={resumeName} onChange={(event) => setResumeName(event.target.value)} placeholder="Resume name" />
          <input className="input min-w-[160px] flex-1" value={resumeLink} onChange={(event) => setResumeLink(event.target.value)} placeholder="Link (Drive/overleaf)" />
          <label className="flex items-center gap-1.5 text-xs">
            <input type="checkbox" checked={resumeDefault} onChange={(event) => setResumeDefault(event.target.checked)} className="h-4 w-4 accent-[var(--primary)]" />
            Default
          </label>
          <button type="button" className="btn-primary px-3 text-xs" disabled={!resumeName.trim()} onClick={() => void addResume()}>
            <Icon name="plus" size={13} /> Add
          </button>
        </div>
      </section>

      <section className="card p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <p className="section-title">Offers & CTC</p>
          <span className="muted text-[11px]">Track every offer</span>
        </div>
        {offers.length ? (
          <ul className="mb-3 space-y-2">
            {offers.map((offer) => (
              <li key={offer.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--border)] px-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{offer.company}{offer.role ? ` — ${offer.role}` : ""}</p>
                  <p className="muted text-[11px]">{offer.ctc || "CTC not set"}{offer.offer_date ? ` · ${formatShortDate(offer.offer_date)}` : ""}</p>
                </div>
                <select
                  className="input w-auto px-2 py-1 text-[11px]"
                  value={offer.status}
                  onChange={(event) => void patchOffer(offer, { status: event.target.value })}
                  aria-label="Offer status"
                >
                  {["Pending", "Accepted", "Declined", "Negotiating"].map((status) => (
                    <option key={status}>{status}</option>
                  ))}
                </select>
                <button
                  type="button"
                  className="icon-btn h-7 w-7 hover:text-rose-500"
                  aria-label={`Delete offer from ${offer.company}`}
                  onClick={() => void api.delete(`/career/offers/${offer.id}`).then(() => offersState.reload())}
                >
                  <Icon name="trash" size={13} />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted mb-3 text-sm">No offers tracked yet.</p>
        )}
        <div className="flex flex-wrap gap-2">
          <input className="input min-w-[120px] flex-1" value={company} onChange={(event) => setCompany(event.target.value)} placeholder="Company" />
          <input className="input min-w-[110px] flex-1" value={role} onChange={(event) => setRole(event.target.value)} placeholder="Role" />
          <input className="input w-[110px]" value={ctc} onChange={(event) => setCtc(event.target.value)} placeholder="CTC (e.g. 12 LPA)" />
          <select className="input w-auto" value={offerStatus} onChange={(event) => setOfferStatus(event.target.value as Offer["status"])} aria-label="Offer status">
            {["Pending", "Accepted", "Declined", "Negotiating"].map((status) => (
              <option key={status}>{status}</option>
            ))}
          </select>
          <button type="button" className="btn-primary px-3 text-xs" disabled={!company.trim()} onClick={() => void addOffer()}>
            <Icon name="plus" size={13} /> Add
          </button>
        </div>
      </section>
    </div>
  );
}

function MatchCard() {
  const toast = useToast();
  const resumesState = useApi<{ items: ResumeVersion[] }>("/career/resumes");
  const [jdText, setJdText] = useState("");
  const [resumeText, setResumeText] = useState("");
  const [resumeId, setResumeId] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{
    score: number;
    matched: string[];
    missing: string[];
    tip: string;
  } | null>(null);

  const run = async () => {
    if (jdText.trim().length < 20) {
      toast.error("Paste a fuller job description (20+ characters).");
      return;
    }
    setBusy(true);
    try {
      const body = await api.post<{
        score: number;
        matched: string[];
        missing: string[];
        tip: string;
      }>("/career/match", {
        jd_text: jdText,
        resume_text: resumeText,
        resume_id: resumeId ? Number(resumeId) : null,
      });
      setResult(body);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not score the match");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card mb-4 p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <p className="section-title">Resume ↔ JD match</p>
        <span className="muted text-[11px]">Keyword coverage score</span>
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        <Field label="Job description">
          <textarea
            className="input min-h-[120px]"
            value={jdText}
            onChange={(event) => setJdText(event.target.value)}
            placeholder="Paste the job description here…"
          />
        </Field>
        <div className="space-y-3">
          <Field label="Saved resume (uses its notes)">
            <select className="input" value={resumeId} onChange={(event) => setResumeId(event.target.value)}>
              <option value="">None — type resume text below</option>
              {(resumesState.data?.items ?? []).map((resume) => (
                <option key={resume.id} value={resume.id}>
                  {resume.name}
                  {resume.is_default ? " (default)" : ""}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Or paste resume text">
            <textarea
              className="input min-h-[72px]"
              value={resumeText}
              onChange={(event) => setResumeText(event.target.value)}
              placeholder="Skills, tools, projects from your resume…"
            />
          </Field>
        </div>
      </div>
      <button type="button" className="btn-primary mt-3" disabled={busy} onClick={() => void run()}>
        {busy ? <Spinner size={14} /> : <Icon name="analytics" size={14} />} Score match
      </button>
      {result && (
        <div className="mt-4 rounded-xl bg-[var(--card-soft)] p-3">
          <div className="flex flex-wrap items-center gap-3">
            <span className={cn("text-2xl font-black", result.score >= 70 ? "text-emerald-500" : result.score >= 40 ? "text-amber-500" : "text-rose-500")}>
              {result.score}%
            </span>
            <p className="muted max-w-md text-xs leading-relaxed">{result.tip}</p>
          </div>
          {result.missing.length > 0 && (
            <p className="mt-2 text-xs">
              <span className="font-bold text-rose-500">Missing: </span>
              {result.missing.join(", ")}
            </p>
          )}
          {result.matched.length > 0 && (
            <p className="mt-1 text-xs">
              <span className="font-bold text-emerald-500">Matched: </span>
              {result.matched.join(", ")}
            </p>
          )}
        </div>
      )}
    </section>
  );
}

function JobDetailModal({
  job,
  onClose,
  onEdit,
  onDelete,
}: {
  job: Job;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <Modal
      open
      onClose={onClose}
      title={`${job.job_title}`}
      subtitle={`${job.company}${job.location ? ` · ${job.location}` : ""}${job.work_mode ? ` · ${job.work_mode}` : ""}`}
      wide
      footer={
        <>
          <button type="button" className="btn-ghost text-rose-500" onClick={onDelete}>
            <Icon name="trash" size={14} /> Delete
          </button>
          <button type="button" className="btn-primary" onClick={onEdit}>
            <Icon name="edit" size={14} /> Edit
          </button>
        </>
      }
    >
      <div>
        <DetailRow label="Status">{job.status}</DetailRow>
        <DetailRow label="Company">{job.company}</DetailRow>
        <DetailRow label="Salary">{job.salary_range || "—"}</DetailRow>
        <DetailRow label="Applied">{job.application_date ? formatShortDate(job.application_date) : "—"}</DetailRow>
        <DetailRow label="Follow up">{job.follow_up_date ? formatShortDate(job.follow_up_date) : "Not set"}</DetailRow>
        <DetailRow label="Recruiter">
          {[job.recruiter_name, job.recruiter_contact].filter(Boolean).join(" · ") || "—"}
        </DetailRow>
        <DetailRow label="Resume version">{job.resume_version || "—"}</DetailRow>
        {job.job_url && (
          <DetailRow label="Job link">
            <a href={job.job_url} target="_blank" rel="noreferrer" className="break-all text-[var(--primary)] hover:underline">
              {job.job_url}
            </a>
          </DetailRow>
        )}
      </div>
      {job.job_description && (
        <div className="mt-3">
          <p className="muted mb-1 text-[11px] font-bold uppercase tracking-wide">Description</p>
          <p className="whitespace-pre-wrap text-sm leading-relaxed">{job.job_description}</p>
        </div>
      )}
      {job.required_skills && (
        <div className="mt-3">
          <p className="muted mb-1 text-[11px] font-bold uppercase tracking-wide">Required skills</p>
          <p className="whitespace-pre-wrap text-sm leading-relaxed">{job.required_skills}</p>
        </div>
      )}
      {job.cover_letter && (
        <div className="mt-3">
          <p className="muted mb-1 text-[11px] font-bold uppercase tracking-wide">Cover letter</p>
          <p className="whitespace-pre-wrap text-sm leading-relaxed">{job.cover_letter}</p>
        </div>
      )}
      {job.notes && (
        <div className="mt-3 rounded-xl bg-[var(--card-soft)] p-3">
          <p className="muted mb-1 text-[11px] font-bold uppercase tracking-wide">Notes</p>
          <p className="whitespace-pre-wrap text-sm leading-relaxed">{job.notes}</p>
        </div>
      )}
    </Modal>
  );
}

function InterviewDetailModal({
  interview,
  onClose,
  onEdit,
  onDelete,
}: {
  interview: Interview;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <Modal
      open
      onClose={onClose}
      title={`${interview.company} — ${interview.round}`}
      subtitle={`${interview.role || "Role not set"} · ${interview.mode}`}
      wide
      footer={
        <>
          <button type="button" className="btn-ghost text-rose-500" onClick={onDelete}>
            <Icon name="trash" size={14} /> Delete
          </button>
          <button type="button" className="btn-primary" onClick={onEdit}>
            <Icon name="edit" size={14} /> Edit
          </button>
        </>
      }
    >
      <div>
        <DetailRow label="When">
          {formatShortDate(interview.interview_date)} at {interview.interview_time || "—"}
        </DetailRow>
        <DetailRow label="Status">{interview.status}</DetailRow>
        <DetailRow label="Result">{interview.result || "Pending"}</DetailRow>
        <DetailRow label="Interviewer">{interview.interviewer_name || "—"}</DetailRow>
        <DetailRow label="Contact">{interview.contact_details || "—"}</DetailRow>
        {interview.meeting_link && (
          <DetailRow label="Meeting link">
            <a href={interview.meeting_link} target="_blank" rel="noreferrer" className="break-all text-[var(--primary)] hover:underline">
              {interview.meeting_link}
            </a>
          </DetailRow>
        )}
        <DetailRow label="Next round">{interview.next_round_date ? formatShortDate(interview.next_round_date) : "—"}</DetailRow>
      </div>
      {interview.preparation_notes && (
        <div className="mt-3">
          <p className="muted mb-1 text-[11px] font-bold uppercase tracking-wide">Preparation</p>
          <p className="whitespace-pre-wrap text-sm leading-relaxed">{interview.preparation_notes}</p>
        </div>
      )}
      {interview.expected_questions && (
        <div className="mt-3">
          <p className="muted mb-1 text-[11px] font-bold uppercase tracking-wide">Expected questions</p>
          <p className="whitespace-pre-wrap text-sm leading-relaxed">{interview.expected_questions}</p>
        </div>
      )}
      {interview.actual_questions && (
        <div className="mt-3">
          <p className="muted mb-1 text-[11px] font-bold uppercase tracking-wide">Actual questions</p>
          <p className="whitespace-pre-wrap text-sm leading-relaxed">{interview.actual_questions}</p>
        </div>
      )}
      {interview.feedback && (
        <div className="mt-3 rounded-xl bg-[var(--card-soft)] p-3">
          <p className="muted mb-1 text-[11px] font-bold uppercase tracking-wide">Feedback</p>
          <p className="whitespace-pre-wrap text-sm leading-relaxed">{interview.feedback}</p>
        </div>
      )}
      {interview.notes.length > 0 && (
        <div className="mt-3">
          <p className="muted mb-1.5 text-[11px] font-bold uppercase tracking-wide">Notes</p>
          <ul className="space-y-1.5">
            {interview.notes.map((note) => (
              <li key={note.id} className="rounded-xl bg-[var(--card-soft)] px-3 py-2 text-sm">
                <span className="whitespace-pre-wrap">{note.content}</span>
                <span className="muted ml-2 text-[10px]">{formatShortDate(note.created_at)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Modal>
  );
}

export function CareerPage() {
  const toast = useToast();
  const [tab, setTab] = useState<"jobs" | "interviews">("jobs");
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [jobForm, setJobForm] = useState<Job | "new" | null>(null);
  const [interviewForm, setInterviewForm] = useState<Interview | "new" | null>(null);
  const [deletingJob, setDeletingJob] = useState<Job | null>(null);
  const [detailJob, setDetailJob] = useState<Job | null>(null);
  const [detailInterview, setDetailInterview] = useState<Interview | null>(null);
  const [deletingInterview, setDeletingInterview] = useState<Interview | null>(null);
  const [noteDraft, setNoteDraft] = useState<Record<number, string>>({});

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(search.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  const jobsState = useApi<{ items: Job[] }>(`/career/jobs${buildQuery({ search: debounced, status: statusFilter })}`);
  const interviewsState = useApi<{ items: Interview[] }>("/career/interviews");
  const summaryState = useApi<CareerSummary>("/career/summary");

  const jobs = useMemo(() => jobsState.data?.items ?? [], [jobsState.data]);
  const interviews = useMemo(() => interviewsState.data?.items ?? [], [interviewsState.data]);
  const summary = summaryState.data;

  const reloadAll = () => {
    jobsState.reload();
    interviewsState.reload();
    summaryState.reload();
  };

  const updateJobStatus = async (job: Job, status: string) => {
    try {
      await api.patch(`/career/jobs/${job.id}`, { status });
      toast.success(`Moved to ${status}`);
      reloadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update status");
    }
  };

  const removeJob = async () => {
    if (!deletingJob) return;
    try {
      await api.delete(`/career/jobs/${deletingJob.id}`);
      toast.success("Application deleted");
      setDeletingJob(null);
      reloadAll();
    } catch {
      toast.error("Could not delete application");
    }
  };

  const removeInterview = async () => {
    if (!deletingInterview) return;
    try {
      await api.delete(`/career/interviews/${deletingInterview.id}`);
      toast.success("Interview deleted");
      setDeletingInterview(null);
      reloadAll();
    } catch {
      toast.error("Could not delete interview");
    }
  };

  const addNote = async (interview: Interview) => {
    const content = (noteDraft[interview.id] || "").trim();
    if (!content) return;
    try {
      await api.post(`/career/interviews/${interview.id}/notes`, { content });
      setNoteDraft((current) => ({ ...current, [interview.id]: "" }));
      interviewsState.reload();
      toast.success("Note saved");
    } catch {
      toast.error("Could not save note");
    }
  };

  const addPrepTask = async (interview: Interview) => {
    try {
      await api.post("/tasks", {
        title: `Prepare for ${interview.company} — ${interview.round}`,
        category: "IT Career",
        priority: "High",
        due_date: interview.interview_date,
        interview_id: interview.id,
        notes: interview.preparation_notes,
        estimated_minutes: 60,
      });
      toast.success("Prep task added");
    } catch {
      toast.error("Could not add prep task");
    }
  };

  return (
    <div>
      <PageHeader
        title="Career"
        subtitle="Applications, interviews and follow-ups"
        actions={
          <button
            type="button"
            className="btn-primary"
            onClick={() => (tab === "jobs" ? setJobForm("new") : setInterviewForm("new"))}
          >
            <Icon name="plus" size={16} /> <span className="hidden sm:inline">{tab === "jobs" ? "New application" : "Schedule interview"}</span>
          </button>
        }
      />

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Applications" value={summary?.total ?? jobs.length} hint={summary ? `${summary.this_month} this month` : undefined} icon="career" tone="primary" />
        <StatCard label="Active" value={summary?.active ?? "—"} icon="flame" />
        <StatCard label="Interviews" value={summary?.upcoming_interviews ?? "—"} hint="upcoming" icon="calendar" />
        <StatCard label="Offers" value={summary?.offers ?? "—"} hint={summary ? `${summary.conversion_rate}% conversion` : undefined} icon="check" tone="success" />
      </div>

      <ResumesOffersSection />
      <MatchCard />

      <Tabs
        items={[
          { value: "jobs", label: "Applications", count: jobs.length },
          { value: "interviews", label: "Interviews", count: interviews.length },
        ]}
        value={tab}
        onChange={setTab}
        className="mb-4"
      />

      {tab === "jobs" ? (
        <div>
          <div className="mb-3 flex gap-2">
            <div className="relative flex-1">
              <Icon name="search" size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]" />
              <input className="input pl-9" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search company or role..." />
            </div>
            <select className="input w-auto" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
              <option value="">All statuses</option>
              {JOB_STATUSES.map((item) => <option key={item}>{item}</option>)}
            </select>
          </div>
          {jobsState.loading && !jobsState.data ? (
            <LoadingList rows={4} />
          ) : jobsState.error && !jobsState.data ? (
            <ErrorState message={jobsState.error} onRetry={jobsState.reload} />
          ) : jobs.length === 0 ? (
            <EmptyState icon="career" title="No applications yet" message="Add the roles you're pursuing and never lose track of a follow-up." action={<button type="button" className="btn-primary" onClick={() => setJobForm("new")}><Icon name="plus" size={16} /> Add application</button>} />
          ) : (
            <div className="space-y-2">
              {jobs.map((job) => (
                <div key={job.id} className="card p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <button type="button" className="block min-w-0 text-left" onClick={() => setDetailJob(job)}><p className="truncate text-sm font-bold">{job.job_title}</p></button>
                      <p className="muted mt-0.5 text-xs">{job.company}{job.location ? ` · ${job.location}` : ""}{job.work_mode ? ` · ${job.work_mode}` : ""}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button type="button" className="icon-btn h-8 w-8" onClick={() => setJobForm(job)} aria-label="Edit application"><Icon name="edit" size={14} /></button>
                      <button type="button" className="icon-btn h-8 w-8 hover:text-rose-500" onClick={() => setDeletingJob(job)} aria-label="Delete application"><Icon name="trash" size={14} /></button>
                    </div>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <select
                      className={cn("rounded-full border-0 px-2 py-1 text-[11px] font-semibold outline-none", statusClass(job.status))}
                      value={job.status}
                      onChange={(event) => void updateJobStatus(job, event.target.value)}
                    >
                      {JOB_STATUSES.map((status) => <option key={status}>{status}</option>)}
                    </select>
                    {job.application_date && <span className="chip">Applied {formatShortDate(job.application_date)}</span>}
                    {job.follow_up_date && (
                      <span className={cn("chip", job.follow_up_date <= todayISO() && !["Offer Received", "Rejected", "Withdrawn"].includes(job.status) && "text-amber-600 dark:text-amber-300")}>
                        <Icon name="bell" size={11} /> Follow up {formatShortDate(job.follow_up_date)}
                      </span>
                    )}
                    {job.salary_range && <span className="chip">{job.salary_range}</span>}
                    {job.job_url && (
                      <a href={job.job_url} target="_blank" rel="noreferrer" className="chip chip-primary gap-1">
                        <Icon name="external" size={11} /> Job post
                      </a>
                    )}
                  </div>
                  {job.notes && <p className="muted mt-2 line-clamp-2 text-xs">{job.notes}</p>}
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div>
          {interviewsState.loading && !interviewsState.data ? (
            <LoadingList rows={4} />
          ) : interviewsState.error && !interviewsState.data ? (
            <ErrorState message={interviewsState.error} onRetry={interviewsState.reload} />
          ) : interviews.length === 0 ? (
            <EmptyState icon="calendar" title="No interviews yet" message="When you schedule an interview, preparation notes and questions live here." action={<button type="button" className="btn-primary" onClick={() => setInterviewForm("new")}><Icon name="plus" size={16} /> Schedule interview</button>} />
          ) : (
            <div className="space-y-2">
              {interviews.map((interview) => (
                <div key={interview.id} className="card p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button type="button" className="block min-w-0 text-left" onClick={() => setDetailInterview(interview)}><p className="truncate text-sm font-bold">{interview.company}</p></button>
                        <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-semibold", statusClass(interview.status))}>{interview.status}</span>
                        {interview.result && <span className="chip">{interview.result}</span>}
                      </div>
                      <p className="muted mt-0.5 text-xs">{interview.role} · {interview.round}</p>
                      <p className="mt-1 text-xs font-medium">
                        {formatDate(interview.interview_date)} at {formatTime12(interview.interview_time)} · {interview.mode}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button type="button" className="icon-btn h-8 w-8" onClick={() => setInterviewForm(interview)} aria-label="Edit interview"><Icon name="edit" size={14} /></button>
                      <button type="button" className="icon-btn h-8 w-8 hover:text-rose-500" onClick={() => setDeletingInterview(interview)} aria-label="Delete interview"><Icon name="trash" size={14} /></button>
                    </div>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {interview.meeting_link && (
                      <a href={interview.meeting_link} target="_blank" rel="noreferrer" className="chip chip-primary gap-1"><Icon name="external" size={11} /> Meeting link</a>
                    )}
                    <button type="button" className="chip gap-1 hover:text-[var(--primary)]" onClick={() => void addPrepTask(interview)}>
                      <Icon name="plus" size={11} /> Add prep task
                    </button>
                    {interview.prep_tasks?.map((task) => (
                      <span key={task.id} className={cn("chip", task.status === "Completed" && "text-emerald-500")}>{task.status === "Completed" ? "✓ " : ""}{task.title}</span>
                    ))}
                  </div>
                  {interview.preparation_notes && (
                    <div className="mt-2 rounded-xl bg-[var(--card-soft)] p-2.5">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">Preparation notes</p>
                      <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed">{interview.preparation_notes}</p>
                    </div>
                  )}
                  {interview.expected_questions && (
                    <p className="muted mt-2 text-xs"><span className="font-semibold text-[var(--text)]">Expected:</span> {interview.expected_questions}</p>
                  )}
                  {interview.notes.length > 0 && (
                    <div className="mt-2 space-y-1">
                      {interview.notes.map((note) => (
                        <p key={note.id} className="rounded-lg bg-[var(--card-soft)] px-2.5 py-1.5 text-xs">{note.content}</p>
                      ))}
                    </div>
                  )}
                  <div className="mt-2 flex gap-2">
                    <input
                      className="input py-1.5 text-xs"
                      placeholder="Add an interview note..."
                      value={noteDraft[interview.id] || ""}
                      onChange={(event) => setNoteDraft((current) => ({ ...current, [interview.id]: event.target.value }))}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          void addNote(interview);
                        }
                      }}
                    />
                    <button type="button" className="btn-secondary shrink-0 px-3 py-1.5 text-xs" onClick={() => void addNote(interview)}>Add note</button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {jobForm && <JobForm job={jobForm} onClose={() => setJobForm(null)} onSaved={reloadAll} />}
      {interviewForm && <InterviewForm interview={interviewForm} jobs={jobs} onClose={() => setInterviewForm(null)} onSaved={reloadAll} />}
      {detailJob && (
        <JobDetailModal
          job={detailJob}
          onClose={() => setDetailJob(null)}
          onEdit={() => { setDetailJob(null); setJobForm(detailJob); }}
          onDelete={() => { setDetailJob(null); setDeletingJob(detailJob); }}
        />
      )}
      {detailInterview && (
        <InterviewDetailModal
          interview={detailInterview}
          onClose={() => setDetailInterview(null)}
          onEdit={() => { setDetailInterview(null); setInterviewForm(detailInterview); }}
          onDelete={() => { setDetailInterview(null); setDeletingInterview(detailInterview); }}
        />
      )}

      <ConfirmDialog
        open={Boolean(deletingJob)}
        title="Delete application?"
        message={`"${deletingJob?.job_title ?? ""}" at ${deletingJob?.company ?? ""} will be removed.`}
        onClose={() => setDeletingJob(null)}
        onConfirm={() => void removeJob()}
      />
      <ConfirmDialog
        open={Boolean(deletingInterview)}
        title="Delete interview?"
        message={`The ${deletingInterview?.round ?? ""} interview with ${deletingInterview?.company ?? ""} will be removed.`}
        onClose={() => setDeletingInterview(null)}
        onConfirm={() => void removeInterview()}
      />
    </div>
  );
}
