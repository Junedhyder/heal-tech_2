import { MeasurementType } from '@prisma/client';
import { MEASUREMENT_SPECS } from './units.js';

export type SupportedLang = 'en' | 'te';

export function normalizeLang(raw?: string | null): SupportedLang {
  if (raw === 'te') return 'te';
  return 'en';
}

const MEASUREMENT_NAMES: Record<SupportedLang, Record<MeasurementType, string>> = {
  en: {
    SYSTOLIC_BP: 'Systolic BP',
    DIASTOLIC_BP: 'Diastolic BP',
    BLOOD_GLUCOSE: 'Blood Glucose',
    HEART_RATE: 'Heart Rate',
    WEIGHT: 'Weight',
    OXYGEN_SATURATION: 'SpO2',
  },
  te: {
    SYSTOLIC_BP: 'సిస్టోలిక్ BP',
    DIASTOLIC_BP: 'డయాస్టోలిక్ BP',
    BLOOD_GLUCOSE: 'బ్లడ్ గ్లూకోజ్',
    HEART_RATE: 'హృదయ స్పందన రేటు',
    WEIGHT: 'బరువు',
    OXYGEN_SATURATION: 'SpO2',
  },
};

export function getMeasurementName(type: MeasurementType, langRaw?: string | null): string {
  const lang = normalizeLang(langRaw);
  return MEASUREMENT_NAMES[lang][type] ?? MEASUREMENT_SPECS[type].shortLabel;
}

export function buildReminderMessage(
  type: MeasurementType,
  attempt: 1 | 2,
  langRaw?: string | null
): { title: string; message: string } {
  const lang = normalizeLang(langRaw);
  const label = getMeasurementName(type, lang);

  if (lang === 'te') {
    if (attempt === 1) {
      return {
        title: `రిమైండర్: ${label} రీడింగ్ సమయం అయింది`,
        message: `మీ షెడ్యూల్ చేసిన ఆరోగ్య రీడింగ్ (${label}) సమయం అయింది. దయచేసి మీ రీడింగ్‌ను నమోదు చేయండి.`,
      };
    }
    return {
      title: `రెండవ రిమైండర్: ${label} రీడింగ్ ఆలస్యం అయింది`,
      message: `రెండవ రిమైండర్: మీ షెడ్యూల్ చేసిన ${label} రీడింగ్ ఇంకా నమోదు కాలేదు. దయచేసి అందుబాటులో ఉన్నప్పుడు నమోదు చేయండి.`,
    };
  }

  if (attempt === 1) {
    return {
      title: `Reminder: ${label} reading due`,
      message: `Your scheduled health reading (${label}) is due. Please submit your reading.`,
    };
  }
  return {
    title: `Second reminder: ${label} reading overdue`,
    message: `Second reminder: Your scheduled ${label} reading has still not been submitted. Please submit it when available.`,
  };
}

export function buildPatientReminderEmail(params: {
  patientName: string;
  measurementType: MeasurementType;
  attempt: 1 | 2;
  dueAt: Date;
  language?: string | null;
}): { subject: string; text: string; html: string } {
  const lang = normalizeLang(params.language);
  const label = getMeasurementName(params.measurementType, lang);
  const dueStr = params.dueAt.toLocaleString(lang === 'te' ? 'te-IN' : 'en-US');

  if (lang === 'te') {
    const subject =
      params.attempt === 1
        ? `CareTrack రిమైండర్: మీ ${label} రీడింగ్ నమోదు చేయండి`
        : `CareTrack రెండవ రిమైండర్: ${label} రీడింగ్ ఆలస్యం అయింది`;
    const text = `నమస్కారం ${params.patientName},\n\nమీ షెడ్యూల్ చేసిన ${label} రీడింగ్ (నియత సమయం: ${dueStr}) ఇంకా అందలేదు.\nదయచేసి CareTrack పోర్టల్‌లో లాగిన్ అయి మీ రీడింగ్‌ను నమోదు చేయండి.\n\nగమనిక: ఇది కేవలం ఫాలో-అప్ రిమైండర్ మాత్రమే. వైద్య నిర్ధారణ కాదు.\n\n– CareTrack బృందం`;
    const html = `<div style="font-family: 'Noto Sans Telugu', Arial, sans-serif; line-height: 1.6; color: #0f2847;">
      <h2>${subject}</h2>
      <p>నమస్కారం <strong>${params.patientName}</strong>,</p>
      <p>మీ షెడ్యూల్ చేసిన <strong>${label}</strong> రీడింగ్ (నియత సమయం: ${dueStr}) ఇంకా అందలేదు.</p>
      <p>దయచేసి CareTrack పోర్టల్‌లో లాగిన్ అయి మీ రీడింగ్‌ను నమోదు చేయండి.</p>
      <p style="font-size: 12px; color: #64748b; margin-top: 16px;">గమనిక: ఇది కేవలం ఫాలో-అప్ రిమైండర్ మాత్రమే. ఇది వైద్య నిర్ధారణ లేదా చికిత్స సలహా కాదు.</p>
    </div>`;
    return { subject, text, html };
  }

  const subject =
    params.attempt === 1
      ? `CareTrack Reminder: Please submit your ${label} reading`
      : `CareTrack Second Reminder: ${label} reading is overdue`;
  const text = `Hello ${params.patientName},\n\nYour scheduled ${label} reading (due: ${dueStr}) has not been submitted yet.\nPlease log in to CareTrack to submit your reading when available.\n\nNote: This is a follow-up reminder only and does not represent a medical diagnosis.\n\n– CareTrack Team`;
  const html = `<div style="font-family: Inter, Arial, sans-serif; line-height: 1.6; color: #0f2847;">
    <h2>${subject}</h2>
    <p>Hello <strong>${params.patientName}</strong>,</p>
    <p>Your scheduled <strong>${label}</strong> reading (due: ${dueStr}) has not been submitted yet.</p>
    <p>Please log in to CareTrack to submit your reading when available.</p>
    <p style="font-size: 12px; color: #64748b; margin-top: 16px;">Note: This is a follow-up reminder only and does not represent a medical diagnosis or treatment advice.</p>
  </div>`;
  return { subject, text, html };
}

export function buildClinicianFollowUpEmail(params: {
  clinicianName: string;
  patientName: string;
  patientCode: string;
  measurementType: MeasurementType;
  dueAt: Date;
  reminderAttempts: number;
  language?: string | null;
}): { subject: string; text: string; html: string } {
  const lang = normalizeLang(params.language);
  const label = getMeasurementName(params.measurementType, lang);
  const dueStr = params.dueAt.toLocaleString(lang === 'te' ? 'te-IN' : 'en-US');

  if (lang === 'te') {
    const subject = `CareTrack ఫాలో-అప్: ${params.patientName} (${params.patientCode}) – ${label} రీడింగ్ మిస్ అయింది`;
    const text = `నమస్కారం ${params.clinicianName},\n\nరోగి ${params.patientName} (${params.patientCode}) ${params.reminderAttempts} రిమైండర్‌ల తర్వాత కూడా షెడ్యూల్ చేసిన ${label} రీడింగ్ (నియత సమయం: ${dueStr}) నమోదు చేయలేదు.\nదయచేసి CareTrack క్లినీషియన్ డ్యాష్‌బోర్డ్‌లో మిస్డ్-రీడింగ్ అలర్ట్‌ను సమీక్షించి ఫాలో-అప్ నమోదు చేయండి.\n\nగమనిక: రీడింగ్ లేకపోవడాన్ని అసాధారణ కొలతగా పరిగణించకూడదు.\n\n– CareTrack`;
    const html = `<div style="font-family: 'Noto Sans Telugu', Arial, sans-serif; line-height: 1.6; color: #0f2847;">
      <h2>${subject}</h2>
      <p>నమస్కారం <strong>${params.clinicianName}</strong>,</p>
      <p>రోగి <strong>${params.patientName}</strong> (${params.patientCode}) ${params.reminderAttempts} రిమైండర్‌ల తర్వాత కూడా షెడ్యూల్ చేసిన <strong>${label}</strong> రీడింగ్ (నియత సమయం: ${dueStr}) నమోదు చేయలేదు.</p>
      <p>దయచేసి CareTrack క్లినీషియన్ డ్యాష్‌బోర్డ్‌లో అలర్ట్‌ను సమీక్షించి ఫాలో-అప్ నమోదు చేయండి.</p>
      <p style="font-size: 12px; color: #64748b; margin-top: 16px;">గమనిక: మిస్ అయిన రీడింగ్ అసాధారణ కొలత లేదా వైద్య నిర్ధారణ కాదు.</p>
    </div>`;
    return { subject, text, html };
  }

  const subject = `CareTrack Follow-up: ${params.patientName} (${params.patientCode}) – Missed ${label} reading`;
  const text = `Hello ${params.clinicianName},\n\nPatient ${params.patientName} (${params.patientCode}) has not submitted their scheduled ${label} reading (due: ${dueStr}) after ${params.reminderAttempts} reminder(s).\nPlease review the MISSED_READING alert in the CareTrack Clinician Dashboard and record follow-up if needed.\n\nNote: Missing data is tracked separately from abnormal measurements and does not represent a diagnosis.\n\n– CareTrack`;
  const html = `<div style="font-family: Inter, Arial, sans-serif; line-height: 1.6; color: #0f2847;">
    <h2>${subject}</h2>
    <p>Hello <strong>${params.clinicianName}</strong>,</p>
    <p>Patient <strong>${params.patientName}</strong> (${params.patientCode}) has not submitted their scheduled <strong>${label}</strong> reading (due: ${dueStr}) after ${params.reminderAttempts} reminder(s).</p>
    <p>Please review the <code>MISSED_READING</code> alert in the CareTrack Clinician Dashboard and record follow-up if needed.</p>
    <p style="font-size: 12px; color: #64748b; margin-top: 16px;">Note: Missing data is tracked separately from abnormal measurements and does not represent a diagnosis.</p>
  </div>`;
  return { subject, text, html };
}
