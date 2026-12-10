export interface FormField {
  id: string;
  label: string;
  required: boolean;
  type: string;
}

export interface ApplicantFacts {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  location: string;
  linkedinUrl: string;
  githubUrl: string;
  portfolioUrl: string;
  company?: string;
  title?: string;
}

export interface MappedApplication {
  values: Record<string, string>;
  missingRequired: FormField[];
  sensitiveFields: FormField[];
  legalFields: FormField[];
  resumeFields: FormField[];
  coverLetterFields: FormField[];
}

const SENSITIVE = /gender|race|ethnic|veteran|disability|sexual|religion|age|date of birth|ssn|social security|nationality|citizenship|criminal|salary history/i;
const LEGAL = /i agree|i certify|i acknowledge|terms|privacy policy|declaration|consent|e-?signature/i;

export function mapApplicationFields(
  fields: FormField[],
  facts: ApplicantFacts,
  options: { authorizeLegal: boolean },
): MappedApplication {
  const values: Record<string, string> = {};
  const missingRequired: FormField[] = [];
  const sensitiveFields: FormField[] = [];
  const legalFields: FormField[] = [];
  const resumeFields: FormField[] = [];
  const coverLetterFields: FormField[] = [];

  for (const field of fields) {
    const label = `${field.label} ${field.id}`;
    if (SENSITIVE.test(label)) {
      sensitiveFields.push(field);
      if (field.required) missingRequired.push(field);
      continue;
    }
    if (LEGAL.test(label)) {
      legalFields.push(field);
      if (options.authorizeLegal) values[field.id] = "Yes";
      else if (field.required) missingRequired.push(field);
      continue;
    }
    if (/resume|cv\b/i.test(label)) {
      resumeFields.push(field);
      values[field.id] = "[resume file]";
      continue;
    }
    if (/cover letter/i.test(label)) {
      coverLetterFields.push(field);
      values[field.id] = "[cover letter]";
      continue;
    }
    const value = valueFor(label, facts);
    if (value) values[field.id] = value;
    else if (field.required) missingRequired.push(field);
  }

  return { values, missingRequired, sensitiveFields, legalFields, resumeFields, coverLetterFields };
}

export function fieldsFromGreenhouse(questions: unknown): FormField[] {
  if (!Array.isArray(questions)) return [];
  return questions.flatMap((question) => {
    if (!question || typeof question !== "object") return [];
    const row = question as { label?: unknown; required?: unknown; fields?: unknown };
    const nested = Array.isArray(row.fields) ? row.fields : [];
    return nested.flatMap((field) => {
      if (!field || typeof field !== "object") return [];
      const item = field as { name?: unknown; type?: unknown };
      const id = typeof item.name === "string" ? item.name : "";
      if (!id) return [];
      return [{
        id,
        label: typeof row.label === "string" ? row.label : id,
        required: row.required === true,
        type: typeof item.type === "string" ? item.type : "text",
      }];
    });
  });
}

function valueFor(label: string, facts: ApplicantFacts): string {
  const text = label.toLowerCase();
  if (/first.?name/.test(text)) return facts.firstName;
  if (/last.?name|surname/.test(text)) return facts.lastName;
  if (/full.?name|^name\b/.test(text)) return `${facts.firstName} ${facts.lastName}`.trim();
  if (/e-?mail/.test(text)) return facts.email;
  if (/phone|mobile/.test(text)) return facts.phone;
  if (/linkedin/.test(text)) return facts.linkedinUrl;
  if (/github/.test(text)) return facts.githubUrl;
  if (/portfolio|website|url/.test(text)) return facts.portfolioUrl || facts.githubUrl || facts.linkedinUrl;
  if (/location|city/.test(text)) return facts.location;
  if (/current company|employer/.test(text)) return facts.company ?? "";
  if (/current title|designation/.test(text)) return facts.title ?? "";
  return "";
}
