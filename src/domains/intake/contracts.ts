import type { ContactIntake, EmployerIntake, IntakeKind, ProfessionalIntake } from "./schemas";
export type ValidIntake={kind:"employer";payload:EmployerIntake}|{kind:"professional";payload:ProfessionalIntake}|{kind:"contact";payload:ContactIntake};
export type Receipt={reference:string};
export type SubmitResult={kind:"created"|"replayed";receipt:Receipt}|{kind:"conflict"};
export const intakePaths:Record<IntakeKind,string>={employer:"/employers/hire",professional:"/professionals/join",contact:"/contact"};
export const challengeActions:Record<IntakeKind,string>={employer:"employer_intake",professional:"professional_intake",contact:"contact_intake"};
