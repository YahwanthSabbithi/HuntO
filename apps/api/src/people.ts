import type { Prisma } from "@prisma/client";
import {
  preferencesSchema,
  profileSchema,
  settingsSchema,
  type MaterialProfile,
  type MatchPreferences,
  type PreferencesInput,
  type ProfileInput,
  type SettingsInput,
} from "@hunto/shared";
import { getDb } from "./db";
import { HttpError, validationError } from "./http";
import { readObject, readStringArray } from "./json";

const profileInclude = {
  experiences: { orderBy: { sortOrder: "asc" as const } },
  educations: { orderBy: { sortOrder: "asc" as const } },
  skills: true,
  certifications: true,
  projects: { orderBy: { sortOrder: "asc" as const } },
} satisfies Prisma.ProfileInclude;

type ProfileRecord = Prisma.ProfileGetPayload<{ include: typeof profileInclude }>;

export async function getProfileRecord(userId: string): Promise<ProfileRecord> {
  const profile = await getDb().profile.findUnique({ where: { userId }, include: profileInclude });
  if (!profile) throw new HttpError(404, "PROFILE_MISSING", "Create your profile before continuing.");
  return profile;
}

export function toMaterial(profile: ProfileRecord): MaterialProfile {
  return {
    fullName: profile.fullName,
    email: "",
    phone: profile.phone,
    location: profile.location,
    linkedinUrl: profile.linkedinUrl,
    githubUrl: profile.githubUrl,
    portfolioUrl: profile.portfolioUrl,
    designation: profile.designation,
    totalExperienceYears: profile.totalExperienceYears,
    summary: profile.summary,
    achievements: readStringArray(profile.achievementsJson),
    skills: profile.skills.map((skill) => ({
      name: skill.name,
      category: skill.category === "soft" ? "soft" : "technical",
    })),
    experiences: profile.experiences.map((item) => ({
      title: item.title,
      company: item.company,
      description: item.description,
      startDate: item.startDate,
      endDate: item.endDate,
      current: item.current,
    })),
    educations: profile.educations.map((item) => ({
      school: item.school,
      degree: item.degree,
      field: item.field,
      startDate: item.startDate,
      endDate: item.endDate,
    })),
    projects: profile.projects.map((item) => ({
      name: item.name,
      description: item.description,
      url: item.url,
    })),
  };
}

export function profileResponse(profile: ProfileRecord, email: string) {
  return {
    ...toMaterial(profile),
    email,
    softSkills: readStringArray(profile.softSkillsJson),
    experiences: profile.experiences,
    educations: profile.educations,
    skills: profile.skills,
    certifications: profile.certifications,
    projects: profile.projects,
  };
}

export async function saveProfile(userId: string, input: ProfileInput): Promise<ProfileRecord> {
  const profile = await getProfileRecord(userId);
  const soft = input.softSkills.map((name) => ({ name, category: "soft" as const, level: "" }));
  const skills = [...input.skills, ...soft.filter((item) => !input.skills.some((skill) => skill.name.toLowerCase() === item.name.toLowerCase()))];
  await getDb().$transaction([
    getDb().experience.deleteMany({ where: { profileId: profile.id } }),
    getDb().education.deleteMany({ where: { profileId: profile.id } }),
    getDb().skill.deleteMany({ where: { profileId: profile.id } }),
    getDb().certification.deleteMany({ where: { profileId: profile.id } }),
    getDb().project.deleteMany({ where: { profileId: profile.id } }),
    getDb().profile.update({
      where: { id: profile.id },
      data: {
        fullName: input.fullName,
        phone: input.phone,
        location: input.location,
        linkedinUrl: input.linkedinUrl,
        githubUrl: input.githubUrl,
        portfolioUrl: input.portfolioUrl,
        designation: input.designation,
        totalExperienceYears: input.totalExperienceYears,
        summary: input.summary,
        softSkillsJson: JSON.stringify(input.softSkills),
        achievementsJson: JSON.stringify(input.achievements),
        experiences: {
          create: input.experiences.map((item, index) => ({ ...item, sortOrder: index })),
        },
        educations: {
          create: input.educations.map((item, index) => ({ ...item, sortOrder: index })),
        },
        skills: { create: skills },
        certifications: { create: input.certifications },
        projects: { create: input.projects.map((item, index) => ({ ...item, sortOrder: index })) },
      },
    }),
    getDb().user.update({ where: { id: userId }, data: { name: input.fullName || undefined } }),
  ]);
  return getProfileRecord(userId);
}

export function parseProfile(body: unknown): ProfileInput {
  const parsed = profileSchema.safeParse(body ?? {});
  if (!parsed.success) throw validationError(parsed.error, "Check the profile fields.");
  return parsed.data;
}

export async function getPreferences(userId: string) {
  const row = await getDb().jobPreference.findUnique({ where: { userId } });
  if (!row) throw new HttpError(404, "PREFERENCES_MISSING", "Preferences are not available.");
  return preferencesSchema.parse({
    titles: readStringArray(row.titlesJson),
    locations: readStringArray(row.locationsJson),
    workModes: readStringArray(row.workModesJson),
    minSalary: row.minSalary,
    currency: row.currency,
    employmentTypes: readStringArray(row.employmentTypesJson),
    experienceLevel: row.experienceLevel,
    industries: readStringArray(row.industriesJson),
    noticePeriodDays: row.noticePeriodDays,
    targetSkills: readStringArray(row.targetSkillsJson),
    excludedCompanies: readStringArray(row.excludedCompaniesJson),
    applicationMode: row.applicationMode,
    dailyApplicationLimit: row.dailyApplicationLimit,
    minMatchScore: row.minMatchScore,
  });
}

export function toMatchPreferences(value: PreferencesInput): MatchPreferences {
  return {
    titles: value.titles,
    locations: value.locations,
    workModes: value.workModes,
    minSalary: value.minSalary,
    employmentTypes: value.employmentTypes,
    industries: value.industries,
    targetSkills: value.targetSkills,
    excludedCompanies: value.excludedCompanies,
  };
}

export async function savePreferences(userId: string, body: unknown) {
  const parsed = preferencesSchema.safeParse(body ?? {});
  if (!parsed.success) throw validationError(parsed.error, "Check the preference fields.");
  const input = parsed.data;
  await getDb().jobPreference.update({
    where: { userId },
    data: {
      titlesJson: JSON.stringify(input.titles),
      locationsJson: JSON.stringify(input.locations),
      workModesJson: JSON.stringify(input.workModes),
      minSalary: input.minSalary,
      currency: input.currency,
      employmentTypesJson: JSON.stringify(input.employmentTypes),
      experienceLevel: input.experienceLevel,
      industriesJson: JSON.stringify(input.industries),
      noticePeriodDays: input.noticePeriodDays,
      targetSkillsJson: JSON.stringify(input.targetSkills),
      excludedCompaniesJson: JSON.stringify(input.excludedCompanies),
      applicationMode: input.applicationMode,
      dailyApplicationLimit: input.dailyApplicationLimit,
      minMatchScore: input.minMatchScore,
    },
  });
  return input;
}

export async function getSettings(userId: string): Promise<SettingsInput> {
  const row = await getDb().userSettings.findUnique({ where: { userId } });
  if (!row) throw new HttpError(404, "SETTINGS_MISSING", "Settings are not available.");
  const automation = readObject(row.automationJson);
  const privacy = readObject(row.privacyJson);
  const parsed = settingsSchema.safeParse({
    authorizeAutoSubmit: automation.authorizeAutoSubmit === true,
    authorizeLegalDeclarations: automation.authorizeLegalDeclarations === true,
    allowedPlatforms: automation.allowedPlatforms,
    shareUsageAnalytics: privacy.shareUsageAnalytics === true,
    weights: readObject(row.matchWeightsJson),
  });
  return parsed.success ? parsed.data : settingsSchema.parse({});
}

export async function saveSettings(userId: string, body: unknown): Promise<SettingsInput> {
  const parsed = settingsSchema.safeParse(body ?? {});
  if (!parsed.success) throw validationError(parsed.error, "Check the settings fields.");
  const input = parsed.data;
  await getDb().userSettings.update({
    where: { userId },
    data: {
      automationJson: JSON.stringify({
        authorizeAutoSubmit: input.authorizeAutoSubmit,
        authorizeLegalDeclarations: input.authorizeLegalDeclarations,
        allowedPlatforms: input.allowedPlatforms,
      }),
      privacyJson: JSON.stringify({ shareUsageAnalytics: input.shareUsageAnalytics }),
      matchWeightsJson: JSON.stringify(input.weights),
    },
  });
  return input;
}

export async function loadMaterialForUser(userId: string): Promise<MaterialProfile> {
  const user = await getDb().user.findUnique({ where: { id: userId } });
  const material = toMaterial(await getProfileRecord(userId));
  material.email = user?.email ?? "";
  return material;
}
