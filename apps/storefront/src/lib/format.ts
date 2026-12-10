export function splitList(value: string): string[] {
  return value.split(",").map((item) => item.trim()).filter(Boolean);
}

export function joinList(values: string[] | undefined): string {
  return (values ?? []).join(", ");
}

export function when(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

export function labelize(value: string): string {
  return value.replaceAll("_", " ");
}

export function money(job: { salaryText: string; salaryMin: number | null; salaryMax: number | null }): string {
  if (job.salaryText) return job.salaryText;
  if (job.salaryMin && job.salaryMax) return `${job.salaryMin.toLocaleString()}–${job.salaryMax.toLocaleString()}`;
  if (job.salaryMin) return `From ${job.salaryMin.toLocaleString()}`;
  return "Not listed";
}
