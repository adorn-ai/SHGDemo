// Loan application serial numbers (SHG/MM/YYYY/NNN) and revision lookup.
// Columns on loan_registration: form_serial, form_revision, form_serials
// (earlier serials in this application's revision chain), form_updated_at.
// Shared by api/loan-serial.js and the Vite dev proxy. Uses the service
// role client so loan_registration never has to be readable by anon.

import { getSupabaseAdmin } from './supabaseAdmin.js';

// NNN counts up from 001 and restarts at 001 each new month.
export const SERIAL_REGEX = /^SHG\/(0[1-9]|1[0-2])\/\d{4}\/\d{3,}$/;

function normalizeId(value) {
  return String(value || '').replace(/[\s-]/g, '').toUpperCase();
}

function fail(message, status) {
  const err = new Error(message);
  err.status = status;
  return err;
}

async function nextSerial() {
  const supabaseAdmin = getSupabaseAdmin();
  // Month/year in Nairobi time, not the server's UTC clock, so the count
  // rolls over at local midnight on the 1st.
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Nairobi', year: 'numeric', month: '2-digit' })
      .formatToParts(new Date())
      .map((p) => [p.type, p.value])
  );
  const prefix = `SHG/${parts.month}/${parts.year}/`;

  const { data, error } = await supabaseAdmin
    .from('loan_registration')
    .select('form_serial')
    .like('form_serial', `${prefix}%`);
  if (error) {
    console.error('Failed to read existing loan serial numbers:', error);
    throw fail('Could not generate a serial number. Please try again.', 500);
  }

  const highest = (data || []).reduce((max, row) => {
    const n = parseInt(String(row.form_serial).slice(prefix.length), 10);
    return Number.isFinite(n) && n > max ? n : max;
  }, 0);

  return `${prefix}${String(highest + 1).padStart(3, '0')}`;
}

// Loads the earlier application, only if the serial belongs to this
// National ID. Same error for "no such serial" and "someone else's
// serial", so the endpoint can't be used to probe which serials exist.
async function findOwnApplication(serial, nationalId) {
  const cleaned = String(serial || '').trim().toUpperCase();
  if (!SERIAL_REGEX.test(cleaned)) {
    throw fail('Please enter the serial number in the format SHG/MM/YYYY/NNN.', 400);
  }

  const supabaseAdmin = getSupabaseAdmin();
  const { data: row, error } = await supabaseAdmin
    .from('loan_registration')
    .select('*')
    .eq('form_serial', cleaned)
    .maybeSingle();
  if (error) {
    console.error('Failed to look up loan application:', error);
    throw fail('Something went wrong looking up that application.', 500);
  }
  if (!row || normalizeId(row.national_id) !== normalizeId(nationalId)) {
    throw fail('We could not find a loan application with that serial number under your National ID.', 404);
  }
  return row;
}

/**
 * Issues the serial for a new submission. For a revision, also works out
 * the revision number and the chain of earlier serials from the
 * application being revised.
 */
async function issueSerial(revisionOf, nationalId) {
  const serial = await nextSerial();
  if (!revisionOf) {
    return { serial, revision: 1, serials: [] };
  }
  const previous = await findOwnApplication(revisionOf, nationalId);
  const earlier = Array.isArray(previous.form_serials) ? previous.form_serials : [];
  return {
    serial,
    revision: (Number(previous.form_revision) || 1) + 1,
    serials: [...earlier, previous.form_serial],
  };
}

async function lookupRevision(serial, nationalId) {
  const row = await findOwnApplication(serial, nationalId);

  const income = row.income || {};
  const purposes = String(row.loan_purpose || '').split('; ');
  const debts = Array.isArray(row.other_debts) ? row.other_debts : [];
  const witness = row.witness || {};
  const str = (v) => (v === null || v === undefined || v === 0 ? '' : String(v));

  return {
    serial: row.form_serial,
    formData: {
      fullName: str(row.full_name),
      nationalId: str(row.national_id),
      maritalStatus: str(row.marital_status),
      dateOfBirth: str(row.date_of_birth),
      phoneNumber: str(row.phone_number),
      emailAddress: str(row.email_address),
      physicalAddress: str(row.physical_address),
      areaOfResidence: str(row.area_of_residence),
      town: str(row.town),
      estateVillage: str(row.estate_village),
      residenceType: str(row.residence_type),
      monthlyRent: str(row.monthly_rent),
      employmentOrBusiness: str(row.employment_or_business),
      employerAddress: str(row.employer_address),
      employerPhone: str(row.employer_phone),
      position: str(row.position),
      periodInEmployment: str(row.period_in_employment),
      cityTown: str(row.city_town),
      county: str(row.county),
      employerEmail: str(row.employer_email),
      incomeDescription1: str(income.description1),
      incomeAmount1: str(income.amount1),
      incomeDescription2: str(income.description2),
      incomeAmount2: str(income.amount2),
      incomeDescription3: str(income.description3),
      incomeAmount3: str(income.amount3),
      amountRequested: str(row.amount_requested),
      amountInWords: str(row.amount_in_words),
      repayableMonths: str(row.repayable_months),
      loanPurpose1: purposes[0] || '',
      loanPurpose2: purposes[1] || '',
      loanPurpose3: purposes[2] || '',
      otherDebt1: str(debts[0]?.description),
      otherDebtAmount1: str(debts[0]?.amount),
      otherDebt2: str(debts[1]?.description),
      otherDebtAmount2: str(debts[1]?.amount),
      applicantSignatureName: str(row.applicant_signature_name),
      selfGuaranteedAmount: str(row.self_guaranteed_amount),
      selfGuaranteedAmountWords: str(row.self_guaranteed_amount_words),
      totalGuarantorAmountWords: str(row.total_guarantor_amount_words),
      witnessName: str(witness.name),
      witnessMemberNo: str(witness.memberNo),
      witnessPhone: str(witness.phone),
      witnessRelationship: str(witness.relationship),
      witnessSignatureName: str(witness.signatureName),
    },
    loanProducts: Array.isArray(row.loan_products) ? row.loan_products : [],
    guarantors: Array.isArray(row.guarantors) ? row.guarantors : [],
  };
}

/** @param {{ action: 'next' | 'lookup'; serial?: string; nationalId?: string; revisionOf?: string }} body */
export async function handleLoanSerial(body) {
  const { action, serial, nationalId, revisionOf } = body || {};
  if (action === 'next') return issueSerial(revisionOf, nationalId);
  if (action === 'lookup') return lookupRevision(serial, nationalId);
  throw fail('Invalid action', 400);
}
