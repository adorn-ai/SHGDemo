// Vercel serverless function at /api/loan-serial.js.
// action "next": issues the next loan application serial number.
// action "lookup": returns a previous application (serial + National ID
// must match) so a member can submit a revised application.

import { handleLoanSerial } from './_lib/loanSerialHandler.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  try {
    return res.status(200).json(await handleLoanSerial(req.body));
  } catch (error) {
    console.error('Loan serial error:', error);
    return res.status(error.status || 500).json({ error: error.message || 'Request failed' });
  }
}
